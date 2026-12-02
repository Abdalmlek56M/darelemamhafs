namespace Dar.Modules.Secretariat.Contracts;

/// <summary>A teacher as the admin screens read it (/api/teachers). The hourly rate needs finance.read.</summary>
public sealed record AdminTeacher(
    Guid Id, string TeacherCode, string FullName, string? Phone, decimal? HourlyRate, string Status, string? Notes,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, string CircleNames, long CircleCount, string? Gender);

public sealed record TeacherCircleItem(
    Guid Id, string CircleCode, string Name, decimal? MonthlyFee, bool IsActive, long ActiveStudentCount);

public sealed record TeacherSlotItem(
    Guid Id, Guid CircleId, string CircleName, int DayOfWeek, string StartsAt, int DurationMinutes, bool IsActive);

public sealed record TeacherAttendanceItem(
    Guid Id, DateOnly SessionDate, string CircleName, string StartsAt, int DurationMinutes, string Status,
    decimal? HourlyRateSnapshot, decimal? PayableAmount, string? Note, DateTimeOffset MarkedAt,
    long PresentStudentsCount, Guid? ScheduleSlotId);

public sealed record TeacherAttendanceTotals(long PresentSessions, decimal TotalHours, decimal? PayableTotal);

/// <summary>GET /api/teachers/{id}/history: circles, weekly slots, attendance and notes of one teacher.</summary>
public sealed record TeacherHistory(
    AdminTeacher Teacher, IReadOnlyList<TeacherCircleItem> Circles, IReadOnlyList<TeacherSlotItem> ScheduleSlots,
    IReadOnlyList<TeacherAttendanceItem> Attendance, IReadOnlyList<PersonNote> Notes, bool AttendanceVisible,
    bool CirclesVisible, bool FinanceVisible, int AttendanceLimit, long AttendanceTotal, TeacherAttendanceTotals? Totals);
