using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Payroll;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Persistence;
using Npgsql;

namespace Dar.Modules.Attendance.Features.TeacherAttendance;

/// <summary>
/// PUT /api/teacher-attendance/{id}/duration: correct the minutes a present teacher taught (15 to 360); the pay is recalculated from
/// the rate saved on the row. The payroll month is checked inside the transaction, after the row is locked, so a month locked a
/// moment earlier is never changed. Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class TeacherDurationHandler(NpgsqlDataSource db, TeacherDurationRepository repository)
{
    public async Task<IResult> UpdateAsync(Guid id, TeacherAttendanceDurationRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (request.DurationMinutes is < 15 or > 360)
            return Problem("durationMinutes", "مدة الحصة يجب أن تكون من 15 إلى 360 دقيقة.");
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var row = await repository.LockAsync(conn, tx, id, ct);
        if (row is null) return Results.NotFound(new ApiMessage("سجل الحضور غير موجود أو موجود في المهملات."));
        if (row.Status != "present")
            return Results.Conflict(new ApiMessage("لا يمكن تعديل مدة حصة عند تسجيل المعلمة غائبة أو إلغاء الحصة. سجّل الحضور أولًا إذا كانت الحالة غير صحيحة."));
        if (await PayrollLocks.IsLockedAsync(conn, tx, row.SessionDate, ct))
            return Results.Conflict(new ApiMessage("مسير رواتب هذا الشهر مقفل. افتح المسير من شاشة المواعيد قبل تعديل المدة أو الأجر."));
        if (!Money.TryCalculateTeacherPayableAmount(row.HourlyRate, request.DurationMinutes, out var payable))
            return Problem("durationMinutes", "قيمة المستحق الناتج تتجاوز الحد المالي المسموح لهذه الحصة.");

        var actor = AuditActor.IdOrEmpty(principal);
        var saved = await repository.UpdateAsync(conn, tx, id, request.DurationMinutes, payable, actor, ct);
        var after = await repository.SnapshotAsync(conn, tx, id, ct);
        await AuditLogWriter.WriteAsync(conn, tx, actor, principal.FindFirst("display_name")?.Value ?? AuditActor.UnknownName,
            "attendance.duration.update", "teacher_attendance", id,
            detailsJson: JsonSerializer.Serialize(new { durationMinutes = saved.DurationMinutes, payableAmount = saved.Payable }),
            beforeJson: row.Snapshot, afterJson: after,
            requestPath: $"/api/teacher-attendance/{id}/duration", httpMethod: "PUT", canRestore: true, cancellationToken: ct);
        await tx.CommitAsync(ct);
        var finance = FinanceAccess.CanRead(principal);
        return Results.Ok(new UpdatedTeacherDuration(saved.Id, saved.DurationMinutes, finance ? saved.Payable : null, finance ? saved.HourlyRate : null, saved.Status));
    }

    private static IResult Problem(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}
