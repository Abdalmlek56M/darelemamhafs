using System.Security.Claims;
using Dar.Common.Accounts;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Common.Validation;
using Dar.Modules.Secretariat.Contracts;
using Dar.Modules.Secretariat.Domain;
using Dar.Modules.Secretariat.Features.StudentWrites;
using Dar.Modules.Secretariat.Persistence;
using Npgsql;

namespace Dar.Modules.Secretariat.Features.Teachers;

/// <summary>POST/PUT /api/teachers and POST /api/teachers/{id}/notes with the legacy checks, order, statuses and Arabic messages.</summary>
public sealed class TeacherSaveHandler(NpgsqlDataSource db, TeacherWriteRepository teachers, TeacherReadRepository reads)
{
    private const string RateTooLarge = "أجر الساعة يتجاوز الحد المسموح أو لا يمكن تمثيله بدقة منزلتين عشريتين.";

    public async Task<IResult> CreateAsync(TeacherWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var errors = TeacherRules.Validate(request);
        if (errors is not null) return Results.ValidationProblem(errors);
        var canEditMoney = FinanceAccess.CanEdit(principal);
        if (!canEditMoney && request.HourlyRate is not null) return Results.Forbid();
        var rate = 0m;
        if (canEditMoney && request.HourlyRate is null) return Problem("أجر الساعة مطلوب عند إنشاء المعلمة مع صلاحية التعديل المالي.");
        if (canEditMoney && !Money.TryNormalizeNonNegativeCurrency(request.HourlyRate!.Value, out rate)) return Problem(RateTooLarge);
        var code = string.IsNullOrWhiteSpace(request.TeacherCode) ? RecordRules.NewCode("TCH") : request.TeacherCode.Trim();
        var wantsAccount = !string.IsNullOrWhiteSpace(request.Username) || !string.IsNullOrWhiteSpace(request.Password);
        if (wantsAccount)
        {
            var refusal = CheckAccountRequest(request, principal);
            if (refusal is not null) return refusal;
        }
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        try
        {
            var id = await teachers.InsertAsync(conn, tx, request, code, rate, ct);
            if (wantsAccount)
                await LinkedAccounts.CreateAsync(conn, tx, request.Username!, request.FullName.Trim(), request.Password!,
                    TeacherRules.AccountPermissions, teacherId: id, gender: MemberGender.NormalizeOrNull(request.Gender), roleCode: SystemRoles.Teacher, ct: ct);
            await tx.CommitAsync(ct);
            return Results.Created($"/api/teachers/{id}", await reads.FindAsync(id, FinanceAccess.CanRead(principal), ct));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await tx.RollbackAsync(ct);
            var message = ex.ConstraintName?.Contains("username", StringComparison.OrdinalIgnoreCase) == true
                ? "اسم المستخدم مستخدم بالفعل."
                : "كود المعلمة مستخدم بالفعل.";
            return Results.Conflict(new { message });
        }
    }

    public async Task<IResult> UpdateAsync(Guid id, TeacherWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var errors = TeacherRules.Validate(request);
        if (errors is not null) return Results.ValidationProblem(errors);
        var canEditMoney = FinanceAccess.CanEdit(principal);
        if (!canEditMoney && request.HourlyRate is not null) return Results.Forbid();
        decimal? rate = null;
        if (canEditMoney)
        {
            if (request.HourlyRate is null) return Problem("أجر الساعة مطلوب عند تعديل البيانات المالية.");
            if (!Money.TryNormalizeNonNegativeCurrency(request.HourlyRate.Value, out var normalized)) return Problem(RateTooLarge);
            rate = normalized;
        }
        try
        {
            await using var conn = await db.OpenConnectionAsync(ct);
            if (await teachers.UpdateAsync(conn, id, request, rate, ct) == 0) return Results.NotFound();
            await SyncLinkedTeacherUsersAsync(conn, id, request, ct);
            return Results.Ok(await reads.FindAsync(id, FinanceAccess.CanRead(principal), ct));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            return Results.Conflict(new { message = "كود المعلمة مستخدم بالفعل." });
        }
    }

    public async Task<IResult> AddNoteAsync(Guid id, StudentNoteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var errors = StudentRules.ValidateNote(request.NoteText);
        if (errors is not null) return Results.ValidationProblem(errors);
        await using var conn = await db.OpenConnectionAsync(ct);
        var note = await teachers.AddNoteAsync(conn, id, request.NoteText, StudentSaveHandler.ActorOf(principal), principal.FindFirstValue("display_name") ?? principal.Identity?.Name ?? "", ct);
        return note is null ? Results.NotFound() : Results.Created($"/api/teachers/{id}/history", note);
    }

    /// <summary>A sign-in may only be created by users.manage, and never with permissions the creator lacks.</summary>
    private static IResult? CheckAccountRequest(TeacherWriteRequest request, ClaimsPrincipal principal)
    {
        if (!principal.HasClaim("permission", "users.manage")) return Results.Forbid();
        var notHeld = AccountAuthority.NotHeld(principal.FindAll("permission").Select(claim => claim.Value), TeacherRules.AccountPermissions);
        if (notHeld.Count > 0)
            return Results.Json(new { message = "لا يمكنك إنشاء حساب بصلاحيات لا تملكها: " + string.Join("، ", notHeld) }, statusCode: StatusCodes.Status403Forbidden);
        var accountErrors = LinkedAccounts.ValidateCredentials(request.Username, request.Password);
        return accountErrors is null ? null : Results.ValidationProblem(accountErrors);
    }

    private static async Task SyncLinkedTeacherUsersAsync(NpgsqlConnection conn, Guid teacherId, TeacherWriteRequest r, CancellationToken ct)
    {
        var gender = MemberGender.NormalizeOrNull(r.Gender);
        var phone = string.IsNullOrWhiteSpace(r.Phone) ? null : r.Phone.Trim();
        await using var cmd = new NpgsqlCommand("""
            UPDATE app_users
            SET display_name = @name,
                phone = COALESCE(@phone, phone),
                gender = COALESCE(@gender, gender),
                updated_at = now()
            WHERE teacher_id = @tid;
            """, conn);
        cmd.Parameters.AddWithValue("name", r.FullName.Trim());
        cmd.Parameters.AddWithValue("phone", (object?)phone ?? DBNull.Value);
        cmd.Parameters.AddWithValue("gender", (object?)gender ?? DBNull.Value);
        cmd.Parameters.AddWithValue("tid", teacherId);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static IResult Problem(string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { ["hourlyRate"] = [message] });
}
