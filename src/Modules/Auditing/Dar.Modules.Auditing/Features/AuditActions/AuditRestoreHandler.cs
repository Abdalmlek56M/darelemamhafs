using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Modules.Auditing.Features.Trash;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Auditing.Features.AuditActions;

public sealed record AuditRestored(bool Restored, string Message);

/// <summary>
/// POST /api/admin/audit-log/{id}/restore-before: puts the descriptive fields of a record back to the values an audit row saved before a
/// change. Only the columns of the fixed allow-list (AuditedTables.RestoreColumns) are written, never money, attendance or lifecycle
/// columns; a snapshot with money fields needs finance.edit. The restore is itself audited (and can be restored in turn).
/// </summary>
public sealed class AuditRestoreHandler(NpgsqlDataSource db)
{
    public async Task<IResult> RestoreBeforeAsync(long id, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        if (await LockAsync(connection, tx, id, ct) is not { } row)
            return Results.NotFound(new ApiMessage("هذا السجل لا يحتوي على نسخة سابقة قابلة للاسترجاع."));
        if (row.AlreadyRestored) return Results.Conflict(new ApiMessage("تم استرجاع هذا التعديل من قبل."));
        if (row.EntityId is null || row.Snapshot is null || !AuditedTables.RestoreColumns.TryGetValue(row.Entity, out var columns))
            return Results.BadRequest(new ApiMessage("هذا النوع من التعديلات لا يدعم الاسترجاع الآمن بعد."));
        if (TrashRules.HasFinancialFields(row.Snapshot) && !TrashRules.CanEditFinancialValues(principal)) return Results.Forbid();
        var now = await AuditSnapshotReader.ReadAsync(connection, tx, row.Entity, row.EntityId.Value, ct);
        if (now is null) return Results.Conflict(new ApiMessage("السجل الأصلي غير موجود؛ استخدم سلة المهملات إذا كان محذوفًا مؤقتًا."));
        await WriteColumnsAsync(connection, tx, row.Entity, row.EntityId.Value, columns, row.Snapshot, ct);
        await MarkRestoredAsync(connection, tx, id, ct);
        await AuditLogWriter.WriteAsync(connection, tx, AuditActor.IdOf(principal), principal.FindFirstValue("display_name") ?? "",
            "audit.restore_before", row.Entity, row.EntityId.Value, detailsJson: JsonSerializer.Serialize(new { sourceAuditId = id }),
            beforeJson: now, afterJson: row.Snapshot, requestPath: $"/api/admin/audit-log/{id}/restore-before", httpMethod: "POST", canRestore: true, cancellationToken: ct);
        await tx.CommitAsync(ct);
        return Results.Ok(new AuditRestored(true, "تمت استعادة القيم السابقة. راجع السجل الجديد للتأكد."));
    }

    private sealed record Row(string Entity, Guid? EntityId, string? Snapshot, bool AlreadyRestored);

    private static async Task<Row?> LockAsync(NpgsqlConnection connection, NpgsqlTransaction tx, long id, CancellationToken ct)
    {
        await using var get = new NpgsqlCommand("SELECT entity_type,entity_id,before_data::text,restored_at IS NOT NULL FROM audit_log WHERE id=@id AND can_restore=TRUE FOR UPDATE;", connection, tx);
        get.Parameters.AddWithValue("id", id);
        await using var reader = await get.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new Row(reader.GetString(0), reader.IsDBNull(1) ? null : reader.GetGuid(1), reader.IsDBNull(2) ? null : reader.GetString(2), reader.GetBoolean(3));
    }

    /// <summary>Table and column names come only from AuditedTables (fixed lists); the values come from the saved snapshot through jsonb_populate_record.</summary>
    private static async Task WriteColumnsAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string table, Guid entityId, string[] columns, string snapshot, CancellationToken ct)
    {
        var assignments = string.Join(",", columns.Select(c => $"{c}=source.{c}"));
        await using var restore = new NpgsqlCommand($"UPDATE public.{table} AS target SET {assignments} FROM jsonb_populate_record(NULL::public.{table}, @snapshot::jsonb) AS source WHERE target.id=@entityId;", connection, tx);
        restore.Parameters.AddWithValue("snapshot", NpgsqlDbType.Jsonb, snapshot);
        restore.Parameters.AddWithValue("entityId", entityId);
        await restore.ExecuteNonQueryAsync(ct);
    }

    private static async Task MarkRestoredAsync(NpgsqlConnection connection, NpgsqlTransaction tx, long id, CancellationToken ct)
    {
        await using var mark = new NpgsqlCommand("UPDATE audit_log SET restored_at=now(),can_restore=FALSE WHERE id=@id;", connection, tx);
        mark.Parameters.AddWithValue("id", id);
        await mark.ExecuteNonQueryAsync(ct);
    }
}
