namespace Dar.Modules.Meet.LiveKit;

/// <summary>One weekly appointment of a circle (Sunday = 0).</summary>
public sealed record WeeklySlot(int DayOfWeek, TimeOnly StartsAt, int DurationMinutes);

/// <summary>When a "scheduled only" room may be started. Pure, on the Cairo wall clock.</summary>
public static class RoomSchedule
{
    /// <summary>A teacher may open the room a little early and shortly after the lesson ends.</summary>
    public const int EarlyMinutes = 15;
    public const int LateMinutes = 15;

    public static bool IsWithinWindow(IEnumerable<WeeklySlot> slots, DateTime localNow) =>
        // Last week's, this week's and next week's occurrence cover lessons around midnight.
        slots.Any(slot => new[] { -1, 0, 1 }.Any(week =>
        {
            var day = localNow.Date.AddDays(slot.DayOfWeek - (int)localNow.DayOfWeek + week * 7);
            var start = day + slot.StartsAt.ToTimeSpan();
            return localNow >= start.AddMinutes(-EarlyMinutes)
                && localNow <= start.AddMinutes(slot.DurationMinutes + LateMinutes);
        }));
}
