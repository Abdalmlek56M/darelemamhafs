using System.Text.Json;
using Dar.Common.Audit;
using Npgsql;

namespace Dar.Common.Enrollments;

/// <summary>
/// The enrollment status history, kept as audit rows (baseline, pause, resume, end). Moved unchanged from the
/// legacy host so the student status change and the enrollment screens write and read the same events.
/// </summary>
public static class EnrollmentStatusEvents
{
    private const string EventActions = "('enrollment.status.baseline','enrollment.pause','enrollment.resume','enrollment.end')";

    /// <summary>Makes sure an enrollment that predates the status history has its first event.</summary>
    public static async Task EnsureBaselineAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, DateOnly startsOn, string currentStatus, Guid actorId, CancellationToken ct)
    {
        await using var exists = new NpgsqlCommand($"SELECT EXISTS(SELECT 1 FROM audit_log WHERE entity_type='enrollment' AND entity_id=@id AND action_code IN {EventActions});", conn, tx);
        exists.Parameters.AddWithValue("id", enrollmentId);
        if ((bool)(await exists.ExecuteScalarAsync(ct) ?? false)) return;

        // Legacy paused rows have no trustworthy historical pause date. Preserve their old effective history
        // as active from enrollment start, and establish the first provable paused point as today.
        await InsertAsync(conn, tx, enrollmentId, "enrollment.status.baseline", "active", startsOn, "حالة أساس تاريخية؛ لا يتوفر تاريخ موثوق للإيقاف القديم.", actorId, ct);
        if (currentStatus == "paused")
            await InsertAsync(conn, tx, enrollmentId, "enrollment.pause", "paused", DateOnly.FromDateTime(DateTime.Today), "تثبيت حالة الإيقاف القديمة من تاريخ تفعيل سجل الحالات.", actorId, ct);
    }

    public static Task InsertAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, string actionCode, string status, DateOnly effectiveOn, string? reason, Guid actorId, CancellationToken ct) =>
        AuditLogWriter.WriteAsync(conn, tx, actorId, null, actionCode, "enrollment", enrollmentId,
            detailsJson: JsonSerializer.Serialize(new { status, effectiveOn, reason = reason?.Trim() }),
            cancellationToken: ct);

    /// <summary>The newest effective date of the enrollment's status events, or null when it has none.</summary>
    public static async Task<DateOnly?> LatestDateAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand($"SELECT NULLIF(details->>'effectiveOn','')::date FROM audit_log WHERE entity_type='enrollment' AND entity_id=@id AND action_code IN {EventActions} ORDER BY NULLIF(details->>'effectiveOn','')::date DESC,occurred_at DESC,id DESC LIMIT 1;", conn, tx);
        cmd.Parameters.AddWithValue("id", enrollmentId);
        var value = await cmd.ExecuteScalarAsync(ct);
        return value is DateOnly date ? date : null;
    }
}
