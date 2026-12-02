using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Persistence;
using Npgsql;

namespace Dar.Modules.Attendance.Features.StudentAttendance;

/// <summary>
/// POST /api/student-attendance: one mark (present, absent, excused) per student, slot and date. Marking again changes
/// the existing mark instead of adding a second one. Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class StudentAttendanceMarkHandler(NpgsqlDataSource db, StudentAttendanceWriteRepository repository)
{
    private static readonly string[] Statuses = ["present", "absent", "excused"];

    public async Task<IResult> MarkAsync(StudentAttendanceMarkRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!IsValid(request))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["attendance"] = ["حدد الحصة والطالب وتاريخًا مسجلًا اليوم أو قبله وحالة حضور صحيحة."] });
        var actor = AuditActor.IdOf(principal) ?? Guid.Empty;
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        if (!await repository.LockStudentAsync(conn, tx, request.EnrollmentId, ct))
            return Results.NotFound(new ApiMessage("ملف الطالب أو الالتحاق غير موجود."));
        if (!await repository.IsMarkableAsync(conn, tx, request.ScheduleSlotId, request.EnrollmentId, request.SessionDate, request.AllowHistoricalEntry, ct))
            return Results.Conflict(new ApiMessage("الطالب غير مسجل في هذه الحلقة في تاريخ الحصة، أو أن الموعد غير متاح."));

        var note = request.Note?.Trim();
        var existing = await repository.FindExistingAsync(conn, tx, request.ScheduleSlotId, request.EnrollmentId, request.SessionDate, ct);
        var id = existing is null
            ? await repository.InsertAsync(conn, tx, request.ScheduleSlotId, request.EnrollmentId, request.SessionDate, request.Status, note, actor, ct)
            : await repository.UpdateAsync(conn, tx, existing.Id, request.EnrollmentId, request.Status, note, actor, ct);
        var after = await repository.SnapshotAsync(conn, tx, id, ct);
        await AuditLogWriter.WriteAsync(conn, tx, actor, principal.FindFirst("display_name")?.Value ?? AuditActor.UnknownName,
            existing is null ? "student.attendance.create" : "student.attendance.update", "student_attendance", id,
            detailsJson: JsonSerializer.Serialize(new { status = request.Status, sessionDate = request.SessionDate, historicalOverride = request.AllowHistoricalEntry }),
            beforeJson: existing?.Snapshot, afterJson: after,
            requestPath: "/api/student-attendance", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        await tx.CommitAsync(ct);
        return Results.Ok(new SavedStudentAttendance(id, request.Status, request.SessionDate, request.EnrollmentId, request.ScheduleSlotId));
    }

    private static bool IsValid(StudentAttendanceMarkRequest request) =>
        request.ScheduleSlotId != Guid.Empty && request.EnrollmentId != Guid.Empty && request.SessionDate != default
        && request.SessionDate <= DateOnly.FromDateTime(DateTime.Today)
        && Statuses.Contains(request.Status, StringComparer.Ordinal);
}
