using Dar.Common.Pagination;
using Dar.Modules.Attendance.Contracts;
using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>The attendance_requests statements of the admin screen. SQL moved unchanged from the legacy API.</summary>
public sealed class AdminRequestRepository(NpgsqlDataSource dataSource)
{
    /// <summary>What a reopen needs from the locked request.</summary>
    public sealed record ReopenRow(string Status, string? EffectBefore, string? EffectAfter, Guid TeacherId, Guid CircleId, DateOnly? RequestDate);

    private const string ListQuery = """
        SELECT r.id, r.request_type, t.full_name, r.teacher_id, c.name, r.circle_id,
               r.request_date, r.reason, r.status, r.created_at, r.requested_payload::text,
               r.review_note, r.reviewed_at, ta.id, COUNT(*) OVER() AS total
        FROM attendance_requests r
        JOIN teachers t ON t.id=r.teacher_id
        JOIN circles c ON c.id=r.circle_id
        LEFT JOIN teacher_attendance ta ON ta.id=r.attendance_id
        WHERE r.is_trashed=FALSE AND (@status='all' OR r.status=@status)
        ORDER BY (r.status='pending') DESC, r.created_at DESC, r.id
        LIMIT @take OFFSET @skip;
        """;

    /// <summary>An unpaged call returns the first 250; a paged call returns its page.</summary>
    public async Task<(List<AdminRequestRow> Rows, long Total)> ListAsync(string status, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var connection = await dataSource.OpenConnectionAsync(ct);
        await using var command = new NpgsqlCommand(ListQuery, connection);
        command.Parameters.AddWithValue("status", status);
        command.Parameters.AddWithValue("take", paged ? paging.PageSize : 250);
        command.Parameters.AddWithValue("skip", paged ? paging.Offset : 0L);
        return await PagedRows.ReadAsync(command, paged, Map, ct);
    }

    public async Task<string?> LockStatusAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT status FROM attendance_requests WHERE id=@id AND is_trashed=FALSE FOR UPDATE;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        return await command.ExecuteScalarAsync(ct) as string;
    }

    public async Task<ReopenRow?> LockForReopenAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            SELECT status,COALESCE(effect_before::text,''),COALESCE(effect_after::text,''),teacher_id,circle_id,request_date
            FROM attendance_requests WHERE id=@id AND is_trashed=FALSE FOR UPDATE;
            """, connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new ReopenRow(reader.GetString(0), NullIfBlank(reader.GetString(1)), NullIfBlank(reader.GetString(2)),
            reader.GetGuid(3), reader.GetGuid(4), reader.IsDBNull(5) ? null : reader.GetFieldValue<DateOnly>(5));
    }

    public async Task UpdatePendingAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, string reason, DateOnly? date, string? payload, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "UPDATE attendance_requests SET reason=@reason,request_date=@date,requested_payload=@payload::jsonb,updated_at=now() WHERE id=@id;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("reason", reason);
        command.Parameters.AddWithValue("date", (object?)date ?? DBNull.Value);
        command.Parameters.AddWithValue("payload", (object?)payload ?? DBNull.Value);
        await command.ExecuteNonQueryAsync(ct);
    }

    public async Task BackToPendingAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            UPDATE attendance_requests SET status='pending',reviewed_by=NULL,reviewed_at=NULL,review_note=NULL,
                effect_before=NULL,effect_after=NULL,updated_at=now()
            WHERE id=@id;
            """, connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await command.ExecuteNonQueryAsync(ct);
    }

    public async Task TrashAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("UPDATE attendance_requests SET is_trashed=TRUE,updated_at=now() WHERE id=@id;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await command.ExecuteNonQueryAsync(ct);
    }

    private static string? NullIfBlank(string value) => string.IsNullOrWhiteSpace(value) ? null : value;

    private static AdminRequestRow Map(NpgsqlDataReader r) => new(
        r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetGuid(3), r.GetString(4), r.GetGuid(5),
        r.IsDBNull(6) ? null : r.GetFieldValue<DateOnly>(6), r.GetString(7), r.GetString(8), r.GetFieldValue<DateTimeOffset>(9),
        r.IsDBNull(10) ? null : r.GetString(10), r.IsDBNull(11) ? null : r.GetString(11),
        r.IsDBNull(12) ? null : r.GetFieldValue<DateTimeOffset>(12), r.IsDBNull(13) ? null : r.GetGuid(13));
}
