namespace Dar.Modules.Academic.Contracts;

/// <summary>A circle as the admin screens read it (/api/circles). The monthly fee needs finance.read.</summary>
public sealed record AdminCircle(
    Guid Id, string CircleCode, string Name, Guid? TeacherId, string TeacherName, decimal? MonthlyFee,
    string? ScheduleText, bool IsActive, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, long ActiveStudentCount,
    DateOnly StartsOn, string CircleType, bool IsChildren, string? AudienceGender = null);

/// <summary>One enrollment of a circle with this month's charge (GET /api/circles/{id}/students).</summary>
public sealed record CircleStudent(
    Guid EnrollmentId, Guid StudentId, string StudentCode, string StudentName, int? AgeYears, DateOnly StartsOn,
    DateOnly? EndsOn, string EnrollmentStatus, decimal? AgreedMonthlyFee, decimal? CurrentMonthDue,
    decimal? CurrentMonthPaid, Guid? ChargeId);

/// <summary>One weekly slot of a circle (GET /api/schedule-slots).</summary>
public sealed record ScheduleSlotRow(
    Guid Id, Guid CircleId, string CircleName, Guid? TeacherId, string TeacherName, int DayOfWeek, string StartsAt,
    int DurationMinutes, bool IsActive, bool CircleIsActive);
