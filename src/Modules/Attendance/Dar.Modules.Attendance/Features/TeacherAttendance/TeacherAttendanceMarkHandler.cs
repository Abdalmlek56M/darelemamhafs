using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Payroll;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Domain;
using Dar.Modules.Attendance.Persistence;
using Npgsql;

namespace Dar.Modules.Attendance.Features.TeacherAttendance;

/// <summary>
/// POST /api/teacher-attendance: mark the teacher of a slot present, absent or cancelled for one past date that falls on the
/// slot's weekday, or a substitute. Marking again changes the same row and keeps a corrected duration. The payroll month is
/// checked on the same connection as the write. Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class TeacherAttendanceMarkHandler(NpgsqlDataSource db, TeacherAttendanceWriteRepository repository)
{
    public async Task<IResult> MarkAsync(TeacherAttendanceMarkRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!TeacherAttendanceRules.IsWellFormed(request)) return Problem("attendance", "حدد الحصة وتاريخها والحالة الصحيحة للحضور.");
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var slot = await repository.LockSlotAsync(conn, tx, request.ScheduleSlotId, ct);
        if (slot is null) return Results.NotFound(new ApiMessage("موعد الحلقة غير موجود أو متوقف."));
        if ((short)request.SessionDate.DayOfWeek != slot.DayOfWeek) return Problem("attendance", "تاريخ الحصة لا يطابق يوم الموعد الأسبوعي المحدد.");
        if (request.SessionDate > CairoTime.Today()) return Problem("attendance", "لا يمكن تسجيل حضور المعلم/المعلمة بتاريخ مستقبلي.");
        if (await PayrollLocks.IsLockedAsync(conn, tx, request.SessionDate, ct))
            return Results.Conflict(new ApiMessage("مسير رواتب هذا الشهر مقفل. افتح المسير من شاشة المواعيد قبل تسجيل أو تعديل الحضور."));

        var teacherId = request.TeacherId ?? slot.AssignedTeacherId;
        if (teacherId is not { } chosen) return Results.Conflict(new ApiMessage("لا يوجد معلم/معلمة مسندة للحلقة؛ اختر معلمًا أو معلمة لهذه الحصة أولًا."));
        if (await repository.FindActiveTeacherAsync(conn, tx, chosen, ct) is not { } teacher)
            return Results.Conflict(new ApiMessage("المعلم/المعلمة المختارة غير نشطة أو غير موجودة."));

        var isSubstitute = slot.AssignedTeacherId is { } assigned && chosen != assigned;
        var existing = await repository.LockExistingAsync(conn, tx, request.ScheduleSlotId, request.SessionDate, ct);
        if (!TeacherAttendanceRules.TryPay(request.Status, teacher.HourlyRate, slot.DurationMinutes, chosen, existing, out var payable, out var conflictPayable))
            return Problem("teacherId", "المستحق المحسوب من Snapshot أجر الساعة لهذه الحصة يتجاوز الحد المالي المسموح.");

        var values = new MarkValues(request.ScheduleSlotId, slot.CircleId, chosen, request.SessionDate, slot.StartsAt, slot.DurationMinutes,
            request.Status, teacher.HourlyRate, payable, conflictPayable,
            TeacherAttendanceRules.NoteFor(isSubstitute, slot.AssignedTeacherName, request.Note), AuditActor.IdOrEmpty(principal));
        var saved = await repository.UpsertAsync(conn, tx, values, ct);
        await tx.CommitAsync(ct);
        var finance = FinanceAccess.CanRead(principal);
        return Results.Ok(new SavedTeacherAttendance(saved.Id, finance ? saved.Payable : null, finance ? saved.HourlyRate : null,
            chosen, teacher.Name, isSubstitute, request.Status, request.SessionDate, request.ScheduleSlotId));
    }

    private static IResult Problem(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}
