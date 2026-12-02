using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Enrollments;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Dar.Modules.Academic.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Features.Enrollments;

/// <summary>
/// PATCH /api/enrollments/{id}/end. Ends an active or paused enrollment on a date that is neither in the future nor
/// before its start or its last status change. Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class EnrollmentEndHandler(NpgsqlDataSource db, EnrollmentWriteRepository repository)
{
    public async Task<IResult> EndAsync(Guid id, EnrollmentEndRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var endsOn = request.EndsOn ?? EnrollmentReplies.Today();
        if (EnrollmentReplies.IsFuture(endsOn)) return EnrollmentReplies.Problem("endsOn", "تاريخ نهاية الالتحاق لا يمكن أن يكون في المستقبل.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var enrollment = await repository.LockAsync(conn, tx, id, null, ct);
        if (enrollment is null) return Results.NotFound();
        if (enrollment.Status == "ended" || endsOn < enrollment.StartsOn)
            return EnrollmentReplies.Conflict("لم يُنهَ الالتحاق. تأكد أنه نشط أو متوقف مؤقتًا وأن تاريخ النهاية ليس قبل البداية.");
        var actor = AuditActor.IdOrEmpty(principal);
        var late = await EnrollmentHistoryGate.CheckAsync(conn, tx, id, enrollment, endsOn, actor, "endsOn", "تاريخ نهاية الالتحاق لا يمكن أن يسبق آخر تغيير حالة مسجل.", ct);
        if (late is not null) return late;
        if (!await repository.EndAsync(conn, tx, id, endsOn, ct)) return EnrollmentReplies.Raced();
        await EnrollmentStatusEvents.InsertAsync(conn, tx, id, "enrollment.end", "ended", endsOn, "إنهاء الالتحاق من تفاصيل الحلقة.", actor, ct);
        await tx.CommitAsync(ct);
        var fee = FinanceAccess.CanRead(principal) ? enrollment.AgreedMonthlyFee : (decimal?)null;
        return Results.Ok(new EndedEnrollment(id, enrollment.StudentId, enrollment.CircleId, enrollment.StartsOn, endsOn, fee, "ended"));
    }
}
