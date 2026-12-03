using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>The SQL the trash handlers share. Table names only ever come from the fixed allow-list (AuditedTables.Trash), never from input.</summary>
public static class TrashStore
{
    public const int DefaultRetentionDays = 30;

    public static async Task<int> RetentionDaysAsync(NpgsqlDataSource db, CancellationToken ct)
    {
        await using var command = db.CreateCommand("SELECT trash_retention_days FROM school_settings WHERE id=1;");
        return (int)(await command.ExecuteScalarAsync(ct) ?? DefaultRetentionDays);
    }

    /// <summary>The open (not restored, not purged) trash row, locked for this transaction; null when none.</summary>
    public static async Task<TrashRecord?> LockOpenAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, CancellationToken ct)
    {
        await using var get = new NpgsqlCommand("SELECT entity_type,entity_id,display_name,parent_trash_id FROM trash_items WHERE id=@id AND restored_at IS NULL AND purged_at IS NULL FOR UPDATE;", connection, tx);
        get.Parameters.AddWithValue("id", id);
        await using var reader = await get.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new TrashRecord(id, reader.GetString(0), reader.GetGuid(1), reader.GetString(2), reader.IsDBNull(3) ? null : reader.GetGuid(3));
    }

    public static async Task<bool> ParentIsOpenAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid parentId, CancellationToken ct)
    {
        await using var parent = new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM trash_items WHERE id=@id AND restored_at IS NULL AND purged_at IS NULL);", connection, tx);
        parent.Parameters.AddWithValue("id", parentId);
        return Convert.ToBoolean(await parent.ExecuteScalarAsync(ct));
    }

    /// <summary>Sets is_trashed on one row; false when no row had the opposite value (already there, or missing).</summary>
    public static async Task<bool> SetTrashedAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string table, Guid id, bool trashed, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand($"UPDATE public.{table} SET is_trashed=@to WHERE id=@id AND is_trashed=@from;", connection, tx);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("to", trashed);
        command.Parameters.AddWithValue("from", !trashed);
        return await command.ExecuteNonQueryAsync(ct) > 0;
    }

    public static async Task InsertAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, string type, Guid entityId, string displayName,
        string snapshot, Guid? parentId, Guid? actor, string actorName, int days, CancellationToken ct)
    {
        await using var insert = new NpgsqlCommand("INSERT INTO trash_items(id,entity_type,entity_id,display_name,record_snapshot,parent_trash_id,deleted_by,deleted_by_name,expires_at) VALUES(@id,@type,@entity,@name,@snapshot::jsonb,@parent,@actor,@actorName,now()+(@days||' days')::interval);", connection, tx);
        insert.Parameters.AddWithValue("id", id);
        insert.Parameters.AddWithValue("type", type);
        insert.Parameters.AddWithValue("entity", entityId);
        insert.Parameters.AddWithValue("name", displayName);
        insert.Parameters.AddWithValue("snapshot", NpgsqlDbType.Jsonb, snapshot);
        insert.Parameters.AddWithValue("parent", (object?)parentId ?? DBNull.Value);
        insert.Parameters.AddWithValue("actor", (object?)actor ?? DBNull.Value);
        insert.Parameters.AddWithValue("actorName", actorName);
        insert.Parameters.AddWithValue("days", days);
        await insert.ExecuteNonQueryAsync(ct);
    }

    public static Task MarkRestoredAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, CancellationToken ct) =>
        ExecuteAsync(connection, tx, "UPDATE trash_items SET restored_at=now(),purge_error=NULL WHERE id=@id;", id, ct);

    public static Task MarkPurgedAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, CancellationToken ct) =>
        ExecuteAsync(connection, tx, "UPDATE trash_items SET purged_at=now(),purge_error=NULL WHERE id=@id;", id, ct);

    private static async Task ExecuteAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string sql, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection, tx);
        command.Parameters.AddWithValue("id", id);
        await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Marks the child's open trash row restored (only the row under this parent).</summary>
    public static async Task MarkChildAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid parentId, RelatedRecord child, bool purged, CancellationToken ct)
    {
        var column = purged ? "purged_at" : "restored_at";
        await using var mark = new NpgsqlCommand($"UPDATE trash_items SET {column}=now(),purge_error=NULL WHERE parent_trash_id=@parent AND entity_type=@type AND entity_id=@id AND restored_at IS NULL{(purged ? "" : " AND purged_at IS NULL")};", connection, tx);
        mark.Parameters.AddWithValue("parent", parentId);
        mark.Parameters.AddWithValue("type", child.Type);
        mark.Parameters.AddWithValue("id", child.Id);
        await mark.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Deletes one trashed row for good (a row that is not in the trash is left alone); returns the rows deleted.</summary>
    public static async Task<int> DeleteTrashedAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string table, Guid id, CancellationToken ct)
    {
        await using var delete = new NpgsqlCommand($"DELETE FROM public.{table} WHERE id=@id AND is_trashed=TRUE;", connection, tx);
        delete.Parameters.AddWithValue("id", id);
        return await delete.ExecuteNonQueryAsync(ct);
    }
}
