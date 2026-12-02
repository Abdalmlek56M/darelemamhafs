using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Enrollments;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Dar.Modules.Academic.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Features.Enrollments;

/// <summary>
/// POST /api/circle-enrollments/bulk. Up to 200 students join one circle in one transaction; students that already
/// hold an open enrollment there are skipped and counted. Same checks, order, statuses and messages as the legacy API.
/// </summary>
public sealed class EnrollmentBulkHandler(NpgsqlDataSource db, EnrollmentWriteRepository repository)
{
    public async Task<IResult> BulkAsync(BulkEnrollmentWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (request.CircleId == Guid.Empty) return EnrollmentReplies.Problem("enrollment", "اختر الحلقة.");
        if (request.StartsOn == default) return EnrollmentReplies.Problem("startsOn", "حدد تاريخ بداية الالتحاق.");
        if (request.AllowClosedCircle && !principal.HasClaim("permission", "circles.edit")) return Results.Forbid();

        var requested = EnrollmentRules.BulkStudents(request);
        if (requested.Length == 0) return EnrollmentReplies.Problem("students", "اختر طالبة واحدة على الأقل.");
        var studentIds = requested.Select(item => item.StudentId).ToArray();
        var notYours = await EnrollableStudentsGuard.RequireAsync(db, principal, studentIds, ct);
        if (notYours is not null) return notYours;
        var (refusal, fees) = EnrollmentFeeGate.ForBulk(principal, requested);
        if (refusal is not null) return refusal;
        return await SaveAsync(request, requested, fees, principal, ct);
    }

    private async Task<IResult> SaveAsync(BulkEnrollmentWriteRequest request, BulkEnrollmentStudent[] requested, decimal?[] fees, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        if (await repository.CircleIsActiveAsync(conn, tx, request.CircleId, ct) is not { } circleActive)
            return Results.NotFound(new { message = "الحلقة غير موجودة." });
        if (!circleActive && !request.AllowClosedCircle)
            return EnrollmentReplies.Conflict("الحلقة متوقفة. فعّلها أولًا أو استخدم خيار السماح بالحلقة المتوقفة.");

        var list = JsonSerializer.Serialize(requested.Select((item, index) => new { student_id = item.StudentId, fee = fees[index] }));
        var added = await repository.InsertManyAsync(conn, tx, request.CircleId, request.StartsOn, list, ct);
        var actor = AuditActor.IdOrEmpty(principal);
        foreach (var (enrollmentId, _) in added)
            await EnrollmentStatusEvents.InsertAsync(conn, tx, enrollmentId, "enrollment.status.baseline", "active", request.StartsOn, "بداية الالتحاق الجماعي.", actor, ct);

        var feesApplied = fees.Count(value => value.HasValue);
        await AuditLogWriter.WriteAsync(conn, tx, actor, null, "enrollment.bulk_create", "circle", request.CircleId,
            detailsJson: JsonSerializer.Serialize(new { requested = requested.Length, added = added.Count, startsOn = request.StartsOn, feesSet = feesApplied }),
            cancellationToken: ct);
        await tx.CommitAsync(ct);
        return Results.Ok(new BulkEnrollmentResult(added.Count, requested.Length - added.Count, feesApplied));
    }
}
