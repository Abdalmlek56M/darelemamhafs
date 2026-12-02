using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Enrollments;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Features.Enrollments;

/// <summary>
/// POST /api/enrollments. A student joins a circle with an agreed fee (the circle fee when the account may not edit
/// money). Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class EnrollmentCreateHandler(NpgsqlDataSource db, EnrollmentWriteRepository repository)
{
    public async Task<IResult> CreateAsync(EnrollmentWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (request.StudentId == Guid.Empty || request.CircleId == Guid.Empty || request.StartsOn == default)
            return EnrollmentReplies.Problem("enrollment", "حدد الطالب والحلقة وتاريخ الالتحاق.");
        var notYours = await EnrollableStudentsGuard.RequireAsync(db, principal, [request.StudentId], ct);
        if (notYours is not null) return notYours;
        var (refusal, fee) = EnrollmentFeeGate.ForCreate(principal, request.AgreedMonthlyFee);
        if (refusal is not null) return refusal;
        if (request.AllowClosedCircle && !principal.HasClaim("permission", "circles.edit")) return Results.Forbid();
        try
        {
            return await SaveAsync(request, fee, principal, ct);
        }
        catch (PostgresException ex) when (ex.SqlState == "23503")
        {
            return EnrollmentReplies.Problem("studentOrCircle", "الطالب أو الحلقة غير موجودة.");
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            return EnrollmentReplies.Conflict("الطالب ملتحق بالفعل بهذه الحلقة. أنهِ الالتحاق السابق أولًا إذا كان المقصود تسجيل التحاق جديد.");
        }
    }

    private async Task<IResult> SaveAsync(EnrollmentWriteRequest request, decimal? fee, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        if (!await repository.LockActiveStudentAsync(conn, tx, request.StudentId, ct))
            return EnrollmentReplies.Conflict("لا يمكن إلحاق الطالب؛ تأكد أن ملفه نشط وغير موجود في سلة المهملات.");
        if (await repository.HasOpenInCircleAsync(conn, tx, request.StudentId, request.CircleId, null, ct))
            return EnrollmentReplies.Conflict("الطالب لديه بالفعل التحاق نشط أو متوقف مؤقتًا بهذه الحلقة. استأنف الالتحاق الحالي أو أنهِه قبل إنشاء التحاق جديد.");
        var id = await repository.InsertAsync(conn, tx, request.StudentId, request.CircleId, request.StartsOn, fee, request.AllowClosedCircle, ct);
        if (id is null) return EnrollmentReplies.Conflict("تعذر الإلحاق: تأكد أن الطالب نشط وأن الحلقة نشطة وغير موجودة في سلة المهملات.");
        await EnrollmentStatusEvents.InsertAsync(conn, tx, id.Value, "enrollment.status.baseline", "active", request.StartsOn, "بداية الالتحاق.", AuditActor.IdOrEmpty(principal), ct);
        await tx.CommitAsync(ct);
        var shownFee = FinanceAccess.CanRead(principal) ? fee : null;
        return Results.Created($"/api/enrollments/{id}", new CreatedEnrollment(id.Value, request.StudentId, request.CircleId, request.StartsOn, shownFee, "active"));
    }
}
