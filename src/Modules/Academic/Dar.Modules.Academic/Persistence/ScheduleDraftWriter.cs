using System.Text.Json;
using Dar.Common.Audit;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Npgsql;

namespace Dar.Modules.Academic.Persistence;

/// <summary>
/// Writes the weekly slots and the audit rows of a circle saved together with its schedule, inside the
/// caller's transaction so a failure undoes the circle and every slot. Moved from the legacy endpoints unchanged.
/// </summary>
public sealed class ScheduleDraftWriter
{
    public async Task<List<SavedScheduleSlot>> InsertAsync(
        NpgsqlConnection conn, NpgsqlTransaction tx, Guid circleId, IReadOnlyList<ScheduleSlotDraft> drafts, Guid? actorId, CancellationToken ct)
    {
        var saved = new List<SavedScheduleSlot>();
        foreach (var draft in drafts)
        {
            if (!CircleRules.TryParseSlotTime(draft.StartsAt, out var startsAt))
                throw new InvalidOperationException("تم تمرير وقت موعد غير صالح بعد التحقق.");
            var slotId = await InsertSlotAsync(conn, tx, circleId, draft, startsAt, ct);
            await AuditLogWriter.WriteAsync(conn, tx, actorId, null, "schedule.create", "circle_schedule_slot", slotId,
                detailsJson: JsonSerializer.Serialize(new
                {
                    dayOfWeek = draft.DayOfWeek,
                    startsAt = startsAt.ToString("HH:mm"),
                    durationMinutes = draft.DurationMinutes,
                    atomic = true
                }),
                cancellationToken: ct);
            saved.Add(new SavedScheduleSlot(slotId, circleId, draft.DayOfWeek, startsAt.ToString("HH:mm"), draft.DurationMinutes));
        }
        return saved;
    }

    /// <summary>The audit row of the circle itself (circle.create or circle.update) with the slot count.</summary>
    public Task WriteCircleAuditAsync(
        NpgsqlConnection conn, NpgsqlTransaction tx, Guid? actorId, string actionCode, Guid circleId, string name, Guid? teacherId, int slotCount, CancellationToken ct) =>
        AuditLogWriter.WriteAsync(conn, tx, actorId, null, actionCode, "circle", circleId,
            detailsJson: JsonSerializer.Serialize(new { name = name.Trim(), teacherId, scheduleSlots = slotCount, atomic = true }),
            cancellationToken: ct);

    private static async Task<Guid> InsertSlotAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid circleId, ScheduleSlotDraft draft, TimeOnly startsAt, CancellationToken ct)
    {
        await using var insert = new NpgsqlCommand(
            "INSERT INTO circle_schedule_slots(circle_id,day_of_week,starts_at,duration_minutes,is_active) VALUES(@circle,@day,@time,@duration,TRUE) RETURNING id;", conn, tx);
        insert.Parameters.AddWithValue("circle", circleId);
        insert.Parameters.AddWithValue("day", (short)draft.DayOfWeek);
        insert.Parameters.AddWithValue("time", startsAt);
        insert.Parameters.AddWithValue("duration", draft.DurationMinutes);
        return (Guid)(await insert.ExecuteScalarAsync(ct) ?? throw new InvalidOperationException("لم يرجع سجل الموعد."));
    }
}
