using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>The statements behind marking one student present, absent or excused. SQL moved unchanged from the legacy API.</summary>
public sealed class StudentAttendanceWriteRepository
{
    /// <summary>The mark that already exists for this student, slot and date (under any of the student's enrollments).</summary>
    public sealed record ExistingMark(Guid Id, string Snapshot);

    /// <summary>
    /// Locks the student row so two enrollment records of the same student cannot create parallel marks for one lesson.
    /// False when the enrollment or its student does not exist (or the student is in the trash).
    /// </summary>
    public async Task<bool> LockStudentAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid enrollmentId, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT s.id FROM students s JOIN circle_enrollments ce ON ce.student_id=s.id WHERE ce.id=@enrollment AND s.is_trashed=FALSE FOR UPDATE OF s;",
            connection, transaction);
        command.Parameters.AddWithValue("enrollment", enrollmentId);
        return await command.ExecuteScalarAsync(ct) is Guid;
    }

    /// <summary>True when the slot, the enrollment and the date agree: both live, enrolled that day (history allowed on request), circle started.</summary>
    public async Task<bool> IsMarkableAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid slotId, Guid enrollmentId, DateOnly date, bool allowHistorical, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            SELECT EXISTS(
              SELECT 1
              FROM circle_schedule_slots ss
              JOIN circle_enrollments ce ON ce.circle_id=ss.circle_id
              JOIN circles attendance_circle ON attendance_circle.id=ss.circle_id AND attendance_circle.is_trashed=FALSE
              JOIN students s ON s.id=ce.student_id
              WHERE ss.id=@slot AND ss.is_trashed=FALSE AND ce.id=@enrollment AND ce.is_trashed=FALSE AND s.is_trashed=FALSE
                AND public.dar_enrollment_is_attendance_eligible_on_date(ce.id,@date)
                AND attendance_circle.starts_on<=@date
                AND (ce.ends_on IS NULL OR @date<=ce.ends_on)
                AND (@allowHistorical=TRUE OR ce.starts_on<=@date)
            );
            """, connection, transaction);
        command.Parameters.AddWithValue("slot", slotId);
        command.Parameters.AddWithValue("enrollment", enrollmentId);
        command.Parameters.AddWithValue("date", date);
        command.Parameters.AddWithValue("allowHistorical", allowHistorical);
        return (bool)(await command.ExecuteScalarAsync(ct) ?? false);
    }

    public async Task<ExistingMark?> FindExistingAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid slotId, Guid enrollmentId, DateOnly date, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            SELECT sa.id,to_jsonb(sa)::text FROM student_attendance sa
            JOIN circle_enrollments existing_enrollment ON existing_enrollment.id=sa.enrollment_id
            JOIN circle_enrollments requested_enrollment ON requested_enrollment.id=@enrollment
            WHERE sa.schedule_slot_id=@slot AND sa.session_date=@date AND sa.is_trashed=FALSE
              AND existing_enrollment.student_id=requested_enrollment.student_id
            ORDER BY (sa.enrollment_id=@enrollment) DESC,sa.marked_at DESC,sa.id DESC LIMIT 1 FOR UPDATE OF sa;
            """, connection, transaction);
        command.Parameters.AddWithValue("slot", slotId);
        command.Parameters.AddWithValue("enrollment", enrollmentId);
        command.Parameters.AddWithValue("date", date);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? new ExistingMark(reader.GetGuid(0), reader.GetString(1)) : null;
    }

    public async Task<Guid> UpdateAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, Guid enrollmentId, string status, string? note, Guid actor, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "UPDATE student_attendance SET enrollment_id=@enrollment,status=@status,note=@note,marked_by=@actor,marked_at=now() WHERE id=@id RETURNING id;",
            connection, transaction);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("enrollment", enrollmentId);
        BindMark(command, status, note, actor);
        return (Guid)(await command.ExecuteScalarAsync(ct) ?? throw new InvalidOperationException("لم يتم تحديث الحضور."));
    }

    public async Task<Guid> InsertAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid slotId, Guid enrollmentId, DateOnly date, string status, string? note, Guid actor, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            INSERT INTO student_attendance(schedule_slot_id,enrollment_id,session_date,status,note,marked_by,is_trashed)
            VALUES(@slot,@enrollment,@date,@status,@note,@actor,FALSE) RETURNING id;
            """, connection, transaction);
        command.Parameters.AddWithValue("slot", slotId);
        command.Parameters.AddWithValue("enrollment", enrollmentId);
        command.Parameters.AddWithValue("date", date);
        BindMark(command, status, note, actor);
        return (Guid)(await command.ExecuteScalarAsync(ct) ?? throw new InvalidOperationException("لم يتم حفظ الحضور."));
    }

    public async Task<string?> SnapshotAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT to_jsonb(sa)::text FROM student_attendance sa WHERE id=@id;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        return (string?)await command.ExecuteScalarAsync(ct);
    }

    private static void BindMark(NpgsqlCommand command, string status, string? note, Guid actor)
    {
        command.Parameters.AddWithValue("status", status);
        command.Parameters.AddWithValue("note", (object?)note ?? DBNull.Value);
        command.Parameters.AddWithValue("actor", actor);
    }
}
