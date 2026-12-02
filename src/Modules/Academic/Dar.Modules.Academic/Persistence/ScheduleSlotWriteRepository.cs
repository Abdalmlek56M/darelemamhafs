using Npgsql;

namespace Dar.Modules.Academic.Persistence;

/// <summary>A schedule slot and its circle as the update decision needs them (read under a row lock).</summary>
public sealed record SlotState(Guid CircleId, bool CircleIsActive, Guid? TeacherId, bool CircleIsTrashed, bool IsActive, string BeforeJson);

/// <summary>The schedule slot statements of the admin screens, moved from the legacy endpoints unchanged.</summary>
public sealed class ScheduleSlotWriteRepository
{
    private const string InsertSql = """
        INSERT INTO circle_schedule_slots(circle_id,day_of_week,starts_at,duration_minutes,is_active)
        SELECT c.id,@day,@time,@duration,TRUE FROM circles c
        WHERE c.id=@circle AND c.is_trashed=FALSE AND c.is_active=TRUE AND c.teacher_id IS NOT NULL
        RETURNING id;
        """;

    private const string LockSql = """
        SELECT ss.circle_id, c.is_active, c.teacher_id, c.is_trashed, ss.is_active, to_jsonb(ss)::text
        FROM circle_schedule_slots ss
        JOIN circles c ON c.id = ss.circle_id
        WHERE ss.id=@id AND ss.is_trashed=FALSE
        FOR UPDATE OF ss;
        """;

    /// <summary>The new slot id, or null when the circle is missing, stopped, in the trash or has no teacher.</summary>
    public async Task<Guid?> InsertAsync(NpgsqlConnection conn, Guid circleId, int dayOfWeek, TimeOnly startsAt, int durationMinutes, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(InsertSql, conn);
        command.Parameters.AddWithValue("circle", circleId);
        command.Parameters.AddWithValue("day", (short)dayOfWeek);
        command.Parameters.AddWithValue("time", startsAt);
        command.Parameters.AddWithValue("duration", durationMinutes);
        return await command.ExecuteScalarAsync(ct) is Guid id ? id : null;
    }

    /// <summary>Locks a live slot and reads it with its circle; null when it is missing or in the trash.</summary>
    public async Task<SlotState?> LockAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(LockSql, conn, tx);
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new SlotState(reader.GetGuid(0), reader.GetBoolean(1), reader.IsDBNull(2) ? null : reader.GetGuid(2),
            reader.GetBoolean(3), reader.GetBoolean(4), reader.GetString(5));
    }

    public async Task UpdateAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, int dayOfWeek, TimeOnly startsAt, int durationMinutes, bool isActive, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "UPDATE circle_schedule_slots SET day_of_week=@day,starts_at=@time,duration_minutes=@duration,is_active=@active WHERE id=@id;", conn, tx);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("day", (short)dayOfWeek);
        command.Parameters.AddWithValue("time", startsAt);
        command.Parameters.AddWithValue("duration", durationMinutes);
        command.Parameters.AddWithValue("active", isActive);
        await command.ExecuteNonQueryAsync(ct);
    }

    public async Task<string> ReadJsonAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT to_jsonb(ss)::text FROM circle_schedule_slots ss WHERE ss.id=@id;", conn, tx);
        command.Parameters.AddWithValue("id", id);
        return (string)(await command.ExecuteScalarAsync(ct) ?? "{}");
    }
}
