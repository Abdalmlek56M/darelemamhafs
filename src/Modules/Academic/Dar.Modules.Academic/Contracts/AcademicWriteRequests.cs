namespace Dar.Modules.Academic.Contracts;

/// <summary>Body of POST /api/circles and PUT /api/circles/{id}. Same JSON names and defaults as the legacy API.</summary>
public sealed record CircleWriteRequest(
    string? CircleCode, string Name, Guid? TeacherId, decimal? MonthlyFee, string? ScheduleText, bool IsActive,
    DateOnly StartsOn, string CircleType = "group", bool IsChildren = false, string? AudienceGender = null);

/// <summary>One weekly slot inside a circle save.</summary>
public sealed record ScheduleSlotDraft(int DayOfWeek, string StartsAt, int DurationMinutes);

/// <summary>Body of POST /api/circles/with-schedule and PUT /api/circles/{id}/with-schedule.</summary>
public sealed record CircleWithScheduleRequest(
    string? CircleCode, string Name, Guid? TeacherId, decimal? MonthlyFee, string? ScheduleText, bool IsActive,
    DateOnly StartsOn, IReadOnlyList<ScheduleSlotDraft>? Slots, string CircleType = "group", bool IsChildren = false,
    string? AudienceGender = null)
{
    public CircleWriteRequest AsCircle() =>
        new(CircleCode, Name, TeacherId, MonthlyFee, ScheduleText, IsActive, StartsOn, CircleType, IsChildren, AudienceGender);
}

/// <summary>Body of POST /api/schedule-slots.</summary>
public sealed record ScheduleSlotWriteRequest(Guid CircleId, int DayOfWeek, string StartsAt, int DurationMinutes);

/// <summary>Body of PUT /api/schedule-slots/{id}.</summary>
public sealed record ScheduleSlotUpdateRequest(int DayOfWeek, string StartsAt, int DurationMinutes, bool? IsActive = null);

/// <summary>A slot as a circle save or a slot save answers it.</summary>
public sealed record SavedScheduleSlot(Guid Id, Guid CircleId, int DayOfWeek, string StartsAt, int DurationMinutes);

/// <summary>Answer of the with-schedule saves.</summary>
public sealed record CircleWithScheduleResult(AdminCircle? Circle, IReadOnlyList<SavedScheduleSlot> Slots);
