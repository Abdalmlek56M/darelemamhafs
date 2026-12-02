namespace Dar.Modules.Attendance.Contracts;

/// <summary>One teacher attendance row of a month (GET /api/teacher-attendance). The rate and the pay need finance.read.</summary>
public sealed record TeacherAttendanceRow(
    Guid Id, Guid? ScheduleSlotId, Guid CircleId, string CircleName, Guid TeacherId, string TeacherName, DateOnly SessionDate,
    string StartsAt, int DurationMinutes, string Status, decimal? HourlyRateSnapshot, decimal? PayableAmount, string? Note,
    DateTimeOffset MarkedAt);

/// <summary>Body of POST /api/teacher-attendance. Status is present, absent or cancelled; teacherId names a substitute.</summary>
public sealed record TeacherAttendanceMarkRequest(Guid ScheduleSlotId, DateOnly SessionDate, string Status, string? Note, Guid? TeacherId = null);

/// <summary>The row that was saved. The rate and the pay need finance.read.</summary>
public sealed record SavedTeacherAttendance(
    Guid Id, decimal? PayableAmount, decimal? HourlyRateSnapshot, Guid TeacherId, string TeacherName, bool IsSubstitute,
    string Status, DateOnly SessionDate, Guid ScheduleSlotId);

/// <summary>Body of PUT /api/teacher-attendance/{id}/duration: the minutes the teacher really taught (15 to 360).</summary>
public sealed record TeacherAttendanceDurationRequest(int DurationMinutes);

/// <summary>The row after its duration changed. The rate and the pay need finance.read.</summary>
public sealed record UpdatedTeacherDuration(Guid Id, int DurationMinutes, decimal? PayableAmount, decimal? HourlyRateSnapshot, string Status);
