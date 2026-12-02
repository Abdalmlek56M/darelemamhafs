using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>The statements behind correcting the duration of one teacher attendance row. SQL moved unchanged from the legacy API.</summary>
public sealed class TeacherDurationRepository
{
    /// <summary>The live row as it is now (JSON image included), locked until the transaction ends.</summary>
    public sealed record LockedRow(string Snapshot, decimal HourlyRate, string Status, DateOnly SessionDate);

    public sealed record UpdatedRow(Guid Id, int DurationMinutes, decimal Payable, decimal HourlyRate, string Status);

    public async Task<LockedRow?> LockAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT to_jsonb(a)::text,a.hourly_rate_snapshot,a.status,a.session_date FROM teacher_attendance a WHERE id=@id AND is_trashed=FALSE FOR UPDATE;",
            connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct)
            ? new LockedRow(reader.GetString(0), reader.GetDecimal(1), reader.GetString(2), reader.GetFieldValue<DateOnly>(3))
            : null;
    }

    public async Task<UpdatedRow> UpdateAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, int minutes, decimal payable, Guid actor, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "UPDATE teacher_attendance SET duration_minutes=@duration,payable_amount=@payable,marked_by=@actor,marked_at=now() WHERE id=@id AND status='present' RETURNING id,duration_minutes,payable_amount,hourly_rate_snapshot,status;",
            connection, transaction);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("duration", minutes);
        command.Parameters.AddWithValue("payable", payable);
        command.Parameters.AddWithValue("actor", actor);
        await using var reader = await command.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        return new UpdatedRow(reader.GetGuid(0), reader.GetInt32(1), reader.GetDecimal(2), reader.GetDecimal(3), reader.GetString(4));
    }

    public async Task<string?> SnapshotAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT to_jsonb(a)::text FROM teacher_attendance a WHERE id=@id;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        return (string?)await command.ExecuteScalarAsync(ct);
    }
}
