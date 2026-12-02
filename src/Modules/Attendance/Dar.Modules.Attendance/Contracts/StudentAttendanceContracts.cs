namespace Dar.Modules.Attendance.Contracts;

/// <summary>One saved student attendance mark of a month (GET /api/student-attendance).</summary>
public sealed record StudentAttendanceRow(
    Guid Id, Guid ScheduleSlotId, Guid EnrollmentId, Guid StudentId, string StudentCode, string StudentName,
    Guid CircleId, string CircleName, Guid? TeacherId, string TeacherName, DateOnly SessionDate, string StartsAt,
    string Status, string? Note, DateTimeOffset MarkedAt);

/// <summary>One student of a slot's roster on a date, with the saved mark and whether the enrollment allows a mark that day.</summary>
public sealed record RosterStudent(
    Guid EnrollmentId, Guid StudentId, string StudentCode, string StudentName, string? Status, string? Note,
    bool EligibleForDate, string? EligibilityReason, DateOnly StartsOn, DateOnly? EndsOn, string EnrollmentStatus);

/// <summary>Students counted and present for one session of a month (GET /api/student-attendance/session-summary).</summary>
public sealed record SessionSummaryRow(Guid ScheduleSlotId, DateOnly SessionDate, long TotalStudents, long PresentStudents);

/// <summary>Body of POST /api/student-attendance. Status is present, absent or excused; a historical mark needs allowHistoricalEntry.</summary>
public sealed record StudentAttendanceMarkRequest(
    Guid ScheduleSlotId, Guid EnrollmentId, DateOnly SessionDate, string Status, string? Note, bool AllowHistoricalEntry = false);

/// <summary>The mark that was saved.</summary>
public sealed record SavedStudentAttendance(Guid Id, string Status, DateOnly SessionDate, Guid EnrollmentId, Guid ScheduleSlotId);
