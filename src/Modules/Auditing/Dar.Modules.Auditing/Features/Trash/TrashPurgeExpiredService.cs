using Dar.Common.Audit;
using Npgsql;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// POST /api/admin/trash/purge-expired: removes the trash items whose retention ended, children before parents. Money and historical
/// records stay (they are only ever voided). An item that still has a dependent record keeps a note and is tried again later.
/// </summary>
public sealed class TrashPurgeExpiredService(NpgsqlDataSource db, ILogger<TrashPurgeExpiredService> logger)
{
    private const string Order = "CASE entity_type WHEN 'student-note' THEN 1 WHEN 'payment' THEN 2 WHEN 'student-attendance' THEN 3 WHEN 'teacher-attendance' THEN 4 WHEN 'schedule-slot' THEN 5 WHEN 'advertising-expense' THEN 6 WHEN 'operating-expense' THEN 6 WHEN 'monthly-charge' THEN 7 WHEN 'enrollment' THEN 8 WHEN 'student' THEN 9 WHEN 'teacher' THEN 10 WHEN 'circle' THEN 11 ELSE 12 END";

    public async Task PurgeAsync(CancellationToken ct)
    {
        foreach (var item in await ExpiredAsync(ct))
        {
            ct.ThrowIfCancellationRequested();
            if (TrashRules.FinancialTypes.Contains(item.EntityType))
            {
                logger.LogWarning("Financial trash item {TrashId} ({EntityType}) is retained and will not be purged", item.Id, item.EntityType);
                continue;
            }
            if (!AuditedTables.Trash.TryGetValue(item.EntityType, out var table)) continue;
            await PurgeOneAsync(item, table, ct);
        }
    }

    private async Task<List<TrashRecord>> ExpiredAsync(CancellationToken ct)
    {
        await using var command = db.CreateCommand($"SELECT id,entity_type,entity_id FROM trash_items WHERE restored_at IS NULL AND purged_at IS NULL AND expires_at<=now() ORDER BY {Order}, deleted_at;");
        var expired = new List<TrashRecord>();
        await using var reader = await command.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) expired.Add(new TrashRecord(reader.GetGuid(0), reader.GetString(1), reader.GetGuid(2), "", null));
        return expired;
    }

    private async Task PurgeOneAsync(TrashRecord item, string table, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            await TrashStore.DeleteTrashedAsync(connection, tx, table, item.EntityId, ct);
            await using (var mark = new NpgsqlCommand("UPDATE trash_items SET purged_at=now(),purge_error=NULL WHERE id=@id AND restored_at IS NULL;", connection, tx))
            {
                mark.Parameters.AddWithValue("id", item.Id);
                await mark.ExecuteNonQueryAsync(ct);
            }
            await tx.CommitAsync(ct);
        }
        catch (PostgresException ex) when (ex.SqlState == "23503")
        {
            await tx.RollbackAsync(ct);
            await using var blocked = db.CreateCommand("UPDATE trash_items SET purge_error=@error WHERE id=@id;");
            blocked.Parameters.AddWithValue("error", "تأخر الحذف النهائي لوجود سجلات مرتبطة؛ راجع العلاقات قبل الحذف. " + ex.ConstraintName);
            blocked.Parameters.AddWithValue("id", item.Id);
            await blocked.ExecuteNonQueryAsync(ct);
            logger.LogWarning("Trash item {TrashId} cannot be purged because a dependent record still exists", item.Id);
        }
    }
}
