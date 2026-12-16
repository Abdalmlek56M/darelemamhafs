using Dar.Common.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Persistence;

/// <summary>An enrollment row locked for a status change.</summary>
public sealed record LockedEnrollment(Guid StudentId, Guid CircleId, DateOnly StartsOn, DateOnly? EndsOn, decimal AgreedMonthlyFee, string Status);

/// <summary>
/// The SQL behind the enrollment writes (create, bulk, pause, resume, end). Every method runs inside the caller's
/// transaction; the statements are moved unchanged from the legacy API so locks and conflicts behave the same.
/// </summary>
public sealed class EnrollmentWriteRepository
{
    private const string Open = "status IN ('active','paused')";

    /// <summary>Locks the student row when it is live and active; false means the student cannot be enrolled.</summary>
    public async Task<bool> LockActiveStudentAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid studentId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("SELECT id FROM students WHERE id=@student AND is_trashed=FALSE AND status='active' FOR UPDATE;", conn, tx);
        cmd.Parameters.AddWithValue("student", studentId);
        return await cmd.ExecuteScalarAsync(ct) is Guid;
    }

    /// <summary>Locks the student row of a live student (any status); false when missing or trashed.</summary>
    public async Task<bool> LockLiveStudentAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid studentId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("SELECT id FROM students WHERE id=@student AND is_trashed=FALSE FOR UPDATE;", conn, tx);
        cmd.Parameters.AddWithValue("student", studentId);
        return await cmd.ExecuteScalarAsync(ct) is Guid;
    }

    /// <summary>True when the student already has an open (active or paused) enrollment in the circle, ignoring one enrollment.</summary>
    public async Task<bool> HasOpenInCircleAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid studentId, Guid circleId, Guid? exceptId, CancellationToken ct)
    {
        var except = exceptId.HasValue ? " AND id<>@except" : string.Empty;
        await using var cmd = new NpgsqlCommand($"SELECT EXISTS(SELECT 1 FROM circle_enrollments WHERE student_id=@student AND circle_id=@circle{except} AND is_trashed=FALSE AND {Open});", conn, tx);
        cmd.Parameters.AddWithValue("student", studentId);
        cmd.Parameters.AddWithValue("circle", circleId);
        if (exceptId.HasValue) cmd.Parameters.AddWithValue("except", exceptId.Value);
        return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
    }

    /// <summary>Inserts one enrollment (the circle fee when none is given); null when the student or circle does not qualify.</summary>
    public async Task<Guid?> InsertAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid studentId, Guid circleId, DateOnly startsOn, decimal? fee, bool allowClosed, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("INSERT INTO circle_enrollments(student_id,circle_id,starts_on,agreed_monthly_fee,status) SELECT s.id,c.id,@starts,COALESCE(@fee,c.monthly_fee),'active' FROM students s CROSS JOIN circles c WHERE s.id=@student AND s.is_trashed=FALSE AND s.status='active' AND c.id=@circle AND c.is_trashed=FALSE AND (c.is_active=TRUE OR @allowClosed=TRUE) AND (c.is_children=TRUE OR c.audience_gender IS NULL OR s.gender=c.audience_gender) RETURNING id;", conn, tx);
        cmd.Parameters.AddWithValue("student", studentId);
        cmd.Parameters.AddWithValue("circle", circleId);
        cmd.Parameters.AddWithValue("starts", startsOn);
        cmd.AddNullableDecimal("fee", fee);
        cmd.Parameters.AddWithValue("allowClosed", allowClosed);
        return await cmd.ExecuteScalarAsync(ct) is Guid id ? id : null;
    }

    /// <summary>The circle's is_active flag, or null when the circle is missing or trashed.</summary>
    public async Task<bool?> CircleIsActiveAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid circleId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("SELECT is_active FROM circles WHERE id=@circle AND is_trashed=FALSE;", conn, tx);
        cmd.Parameters.AddWithValue("circle", circleId);
        return await cmd.ExecuteScalarAsync(ct) is bool active ? active : null;
    }

    /// <summary>Enrolls every qualifying student of the json list (student_id, fee) and returns the rows it added.</summary>
    public async Task<List<(Guid EnrollmentId, Guid StudentId)>> InsertManyAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid circleId, DateOnly startsOn, string studentsJson, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("""
            INSERT INTO circle_enrollments(student_id,circle_id,starts_on,agreed_monthly_fee,status)
            SELECT s.id,c.id,@starts,COALESCE(rec.fee,c.monthly_fee),'active'
            FROM jsonb_to_recordset(@students::jsonb) AS rec(student_id uuid, fee numeric)
            JOIN students s ON s.id=rec.student_id AND s.is_trashed=FALSE AND s.status='active'
            CROSS JOIN circles c
            WHERE c.id=@circle AND c.is_trashed=FALSE
              AND (c.is_children=TRUE OR c.audience_gender IS NULL OR s.gender=c.audience_gender)
              AND NOT EXISTS (
                  SELECT 1 FROM circle_enrollments existing
                  WHERE existing.student_id=s.id AND existing.circle_id=c.id
                    AND existing.is_trashed=FALSE AND existing.status IN ('active','paused'))
            ON CONFLICT (student_id,circle_id) WHERE status='active' AND is_trashed=FALSE DO NOTHING
            RETURNING id,student_id;
            """, conn, tx);
        cmd.Parameters.AddWithValue("students", studentsJson);
        cmd.Parameters.AddWithValue("circle", circleId);
        cmd.Parameters.AddWithValue("starts", startsOn);
        var added = new List<(Guid, Guid)>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) added.Add((reader.GetGuid(0), reader.GetGuid(1)));
        return added;
    }

    /// <summary>The student an enrollment belongs to (live rows only), or null.</summary>
    public async Task<Guid?> StudentOfAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("SELECT student_id FROM circle_enrollments WHERE id=@id AND is_trashed=FALSE;", conn, tx);
        cmd.Parameters.AddWithValue("id", enrollmentId);
        return await cmd.ExecuteScalarAsync(ct) is Guid studentId ? studentId : null;
    }

    /// <summary>Locks a live enrollment (optionally only when it belongs to the student); null when missing.</summary>
    public async Task<LockedEnrollment?> LockAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, Guid? studentId, CancellationToken ct)
    {
        var owner = studentId.HasValue ? " AND student_id=@student" : string.Empty;
        await using var cmd = new NpgsqlCommand($"SELECT student_id,circle_id,starts_on,ends_on,agreed_monthly_fee,status FROM circle_enrollments WHERE id=@id{owner} AND is_trashed=FALSE FOR UPDATE;", conn, tx);
        cmd.Parameters.AddWithValue("id", enrollmentId);
        if (studentId.HasValue) cmd.Parameters.AddWithValue("student", studentId.Value);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new LockedEnrollment(reader.GetGuid(0), reader.GetGuid(1), reader.GetFieldValue<DateOnly>(2),
            reader.IsDBNull(3) ? null : reader.GetFieldValue<DateOnly>(3), reader.GetDecimal(4), reader.GetString(5));
    }

    /// <summary>Moves an enrollment from one status to another; false when someone changed it first.</summary>
    public async Task<bool> ChangeStatusAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, string from, string to, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("UPDATE circle_enrollments SET status=@to WHERE id=@id AND status=@from;", conn, tx);
        cmd.Parameters.AddWithValue("id", enrollmentId);
        cmd.Parameters.AddWithValue("from", from);
        cmd.Parameters.AddWithValue("to", to);
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }

    /// <summary>Ends an open enrollment on the date; false when someone changed it first.</summary>
    public async Task<bool> EndAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, DateOnly endsOn, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand($"UPDATE circle_enrollments SET status='ended',ends_on=@ends WHERE id=@id AND {Open};", conn, tx);
        cmd.Parameters.AddWithValue("id", enrollmentId);
        cmd.Parameters.AddWithValue("ends", endsOn);
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }
}
