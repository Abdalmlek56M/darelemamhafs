using Dar.Common.Audit;
using System.Security.Claims;
using Dar.Common.Accounts;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Common.Validation;
using Dar.Modules.Secretariat.Contracts;
using Dar.Modules.Secretariat.Domain;
using Dar.Modules.Secretariat.Persistence;
using Npgsql;

namespace Dar.Modules.Secretariat.Features.StudentWrites;

/// <summary>POST/PUT /api/students and POST /api/students/{id}/notes with the legacy checks, order, statuses and Arabic messages.</summary>
public sealed class StudentSaveHandler(NpgsqlDataSource db, StudentWriteRepository students, StudentReadRepository reads)
{
    public async Task<IResult> CreateAsync(StudentWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var errors = StudentRules.Validate(request);
        if (errors is not null) return Results.ValidationProblem(errors);
        var code = string.IsNullOrWhiteSpace(request.StudentCode) ? RecordRules.NewCode("STU") : request.StudentCode.Trim();
        var wantsAccount = !string.IsNullOrWhiteSpace(request.AccountUsername) || !string.IsNullOrWhiteSpace(request.AccountPassword);
        if (wantsAccount)
        {
            if (!principal.HasClaim("permission", "users.manage")) return Results.Forbid();
            var accountErrors = LinkedAccounts.ValidateCredentials(request.AccountUsername, request.AccountPassword, "accountUsername", "accountPassword");
            if (accountErrors is not null) return Results.ValidationProblem(accountErrors);
        }
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        try
        {
            var id = await students.InsertAsync(conn, tx, request, code, ct);
            if (wantsAccount) await CreateGuardianAccountAsync(conn, tx, id, request, ct);
            await tx.CommitAsync(ct);
            return Results.Created($"/api/students/{id}", await reads.FindAsync(id, FinanceAccess.CanRead(principal), ct));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await tx.RollbackAsync(ct);
            var message = ex.ConstraintName?.Contains("username", StringComparison.OrdinalIgnoreCase) == true
                ? "اسم المستخدم مستخدم بالفعل."
                : "كود الطالب مستخدم بالفعل. اختَر كودًا مختلفًا.";
            return Results.Conflict(new { message });
        }
    }

    public async Task<IResult> UpdateAsync(Guid id, StudentWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var errors = StudentRules.Validate(request);
        if (errors is not null) return Results.ValidationProblem(errors);
        await using var conn = await db.OpenConnectionAsync(ct);
        var savedStatus = await students.StatusOfAsync(conn, id, ct);
        if (savedStatus is null) return Results.NotFound();
        if (!string.Equals(savedStatus, request.Status, StringComparison.Ordinal))
            return Results.Conflict(new { message = "غيّر حالة الطالب من قائمة الحالة؛ تغيير الحالة له إجراءات مرتبطة بالالتحاقات والتاريخ." });
        try
        {
            if (await students.UpdateAsync(conn, id, request, ct) == 0) return Results.NotFound();
            await SyncLinkedStudentUsersAsync(conn, id, request, ct);
            return Results.Ok(await reads.FindAsync(id, FinanceAccess.CanRead(principal), ct));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            return Results.Conflict(new { message = "كود الطالب مستخدم بالفعل. اختَر كودًا مختلفًا." });
        }
    }

    public async Task<IResult> AddNoteAsync(Guid id, StudentNoteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var errors = StudentRules.ValidateNote(request.NoteText);
        if (errors is not null) return Results.ValidationProblem(errors);
        try
        {
            await using var conn = await db.OpenConnectionAsync(ct);
            var note = await students.AddNoteAsync(conn, id, request.NoteText, ActorOf(principal), principal.FindFirstValue("display_name") ?? principal.Identity?.Name ?? "", ct);
            return note is null ? Results.NotFound() : Results.Created($"/api/students/{id}/history", note);
        }
        catch (PostgresException ex) when (ex.SqlState == "23503") { return Results.NotFound(); }
    }

    internal static Guid ActorOf(ClaimsPrincipal user) => AuditActor.IdOrEmpty(user);

    private static async Task SyncLinkedStudentUsersAsync(NpgsqlConnection conn, Guid studentId, StudentWriteRequest r, CancellationToken ct)
    {
        var gender = MemberGender.NormalizeOrNull(r.Gender);
        var phone = string.IsNullOrWhiteSpace(r.Phone) ? null : r.Phone.Trim();
        await using var cmd = new NpgsqlCommand("""
            UPDATE app_users
            SET display_name = @name,
                phone = COALESCE(@phone, phone),
                gender = COALESCE(@gender, gender),
                updated_at = now()
            WHERE student_id = @sid AND COALESCE(role_code, 'student') = 'student';
            """, conn);
        cmd.Parameters.AddWithValue("name", r.FullName.Trim());
        cmd.Parameters.AddWithValue("phone", (object?)phone ?? DBNull.Value);
        cmd.Parameters.AddWithValue("gender", (object?)gender ?? DBNull.Value);
        cmd.Parameters.AddWithValue("sid", studentId);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static Task CreateGuardianAccountAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid studentId, StudentWriteRequest r, CancellationToken ct)
    {
        var isGuardian = !string.IsNullOrWhiteSpace(r.GuardianName);
        var displayName = isGuardian ? r.GuardianName!.Trim() : r.FullName.Trim();
        var gender = MemberGender.NormalizeOrNull(isGuardian ? r.GuardianGender : r.Gender);
        return LinkedAccounts.CreateAsync(conn, tx, r.AccountUsername!, displayName, r.AccountPassword!, LinkedAccounts.StudentPermissions,
            studentId: studentId, guardianName: r.GuardianName, guardianPhone: r.GuardianPhone, gender: gender, roleCode: SystemRoles.Student, ct: ct);
    }
}
