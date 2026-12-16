using Dar.Modules.Attendance.Domain;
using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>The statements behind marking a teacher present, absent or cancelled for a slot and date. SQL moved unchanged from the legacy API.</summary>
public sealed class TeacherAttendanceWriteRepository
{
    /// <summary>The live, active slot and its circle, locked for the transaction. Null when there is none.</summary>
    public async Task<SlotInfo?> LockSlotAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid slotId, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            SELECT ss.circle_id,c.teacher_id,COALESCE(t.full_name,''),ss.starts_at,ss.duration_minutes,ss.day_of_week
            FROM circle_schedule_slots ss JOIN circles c ON c.id=ss.circle_id
            LEFT JOIN teachers t ON t.id=c.teacher_id
            WHERE ss.id=@id AND ss.is_trashed=FALSE AND ss.is_active=TRUE AND c.is_trashed=FALSE AND c.is_active=TRUE
            FOR UPDATE OF ss;
            """, connection, transaction);
        command.Parameters.AddWithValue("id", slotId);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new SlotInfo(reader.GetGuid(0), reader.IsDBNull(1) ? null : reader.GetGuid(1), reader.GetString(2),
            reader.GetFieldValue<TimeOnly>(3), reader.GetInt32(4), reader.GetInt16(5));
    }

    /// <summary>Name and hourly rate of an active, live teacher; null otherwise.</summary>
    public async Task<(string Name, decimal HourlyRate)?> FindActiveTeacherAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid teacherId, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT full_name,hourly_rate FROM teachers WHERE id=@id AND is_trashed=FALSE AND status='active';", connection, transaction);
        command.Parameters.AddWithValue("id", teacherId);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? (reader.GetString(0), reader.GetDecimal(1)) : null;
    }

    /// <summary>The row already saved for the slot and date (locked), if any.</summary>
    public async Task<ExistingAttendance?> LockExistingAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid slotId, DateOnly date, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT teacher_id,hourly_rate_snapshot,duration_minutes FROM teacher_attendance WHERE schedule_slot_id=@slot AND session_date=@date AND is_trashed=FALSE FOR UPDATE;",
            connection, transaction);
        command.Parameters.AddWithValue("slot", slotId);
        command.Parameters.AddWithValue("date", date);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? new ExistingAttendance(reader.GetGuid(0), reader.GetDecimal(1), reader.GetInt32(2)) : null;
    }

    /// <summary>Inserts the mark or, when the slot and date already have one, changes it (the corrected duration and the old rate of the same teacher are kept).</summary>
    public async Task<SavedMark> UpsertAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, MarkValues values, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            INSERT INTO teacher_attendance(schedule_slot_id,circle_id,teacher_id,session_date,scheduled_start,duration_minutes,status,hourly_rate_snapshot,payable_amount,note,marked_by)
            VALUES(@slot,@circle,@teacher,@date,@start,@duration,@status,@rate,@payable,@note,@actor)
            ON CONFLICT (schedule_slot_id, session_date) WHERE is_trashed = FALSE DO UPDATE SET
                teacher_id=EXCLUDED.teacher_id,
                hourly_rate_snapshot=CASE
                    WHEN teacher_attendance.teacher_id IS DISTINCT FROM EXCLUDED.teacher_id THEN EXCLUDED.hourly_rate_snapshot
                    ELSE teacher_attendance.hourly_rate_snapshot
                END,
                scheduled_start=EXCLUDED.scheduled_start,
                -- Preserve an explicitly corrected actual duration; re-marking a session
                -- must not silently reset payroll to the scheduled slot length.
                duration_minutes=teacher_attendance.duration_minutes,status=EXCLUDED.status,note=EXCLUDED.note,
                marked_by=EXCLUDED.marked_by,marked_at=now(),
                payable_amount=CASE WHEN EXCLUDED.status='present' THEN @conflictPayable ELSE 0 END
            RETURNING id,payable_amount,hourly_rate_snapshot;
            """, connection, transaction);
        command.Parameters.AddWithValue("slot", values.SlotId);
        command.Parameters.AddWithValue("circle", values.CircleId);
        command.Parameters.AddWithValue("teacher", values.TeacherId);
        command.Parameters.AddWithValue("date", values.SessionDate);
        command.Parameters.AddWithValue("start", values.StartsAt);
        command.Parameters.AddWithValue("duration", values.DurationMinutes);
        command.Parameters.AddWithValue("status", values.Status);
        command.Parameters.AddWithValue("rate", values.HourlyRate);
        command.Parameters.AddWithValue("payable", values.Payable);
        command.Parameters.AddWithValue("conflictPayable", values.ConflictPayable);
        command.Parameters.AddWithValue("note", string.IsNullOrWhiteSpace(values.Note) ? DBNull.Value : values.Note.Trim());
        command.Parameters.AddWithValue("actor", values.Actor);
        await using var saved = await command.ExecuteReaderAsync(ct);
        if (!await saved.ReadAsync(ct)) throw new InvalidOperationException("لم يتم حفظ سجل حضور المعلمة.");
        return new SavedMark(saved.GetGuid(0), saved.GetDecimal(1), saved.GetDecimal(2));
    }
}
