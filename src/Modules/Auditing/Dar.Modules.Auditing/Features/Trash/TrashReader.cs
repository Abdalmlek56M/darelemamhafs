using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// The open trash items (GET /api/admin/trash). A restricted account sees only the items it could also restore or purge (the same
/// per-item rule), and a reader without finance.read gets the kind of record instead of its name and no money in the snapshot.
/// </summary>
public sealed class TrashReader(NpgsqlDataSource db)
{
    private const int UnpagedLimit = 5000;

    private const string ListSql = """
        SELECT id,entity_type,entity_id,display_name,deleted_by_name,deleted_at,expires_at,purged_at,purge_error,record_snapshot::text,COUNT(*) OVER() AS total
        FROM trash_items
        WHERE restored_at IS NULL AND purged_at IS NULL AND (@scope_all OR id = ANY(@allowed_trash))
        ORDER BY deleted_at DESC,(parent_trash_id IS NOT NULL),id DESC LIMIT @take OFFSET @skip;
        """;

    public async Task<(List<TrashItem> Rows, long Total)> ListAsync(ClaimsPrincipal principal, PageRequest paging, bool paged, CancellationToken ct)
    {
        var financeVisible = TrashRules.CanReadFinance(principal);
        var scope = await ScopeSql.LoadAsync(db, principal, ct);
        var allowed = scope.All ? [] : await AllowedIdsAsync(scope, ct);
        await using var cmd = db.CreateCommand(ListSql);
        cmd.Parameters.AddWithValue("scope_all", scope.All);
        cmd.Parameters.Add(new NpgsqlParameter("allowed_trash", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = allowed });
        cmd.Parameters.AddWithValue("take", paged ? paging.PageSize : UnpagedLimit);
        cmd.Parameters.AddWithValue("skip", paged ? paging.Offset : 0L);
        var rows = new List<TrashItem>();
        long total = 0;
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                rows.Add(Map(reader, financeVisible));
            }
        }
        return (rows, await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct));
    }

    private static TrashItem Map(NpgsqlDataReader r, bool financeVisible) => new(
        r.GetGuid(0), r.GetString(1), r.GetGuid(2), financeVisible ? r.GetString(3) : TrashRules.SafeDisplayName(r.GetString(1)),
        r.IsDBNull(4) ? "غير معروف" : r.GetString(4), r.GetFieldValue<DateTimeOffset>(5), r.GetFieldValue<DateTimeOffset>(6),
        r.IsDBNull(7) ? null : r.GetFieldValue<DateTimeOffset>(7), r.IsDBNull(8) ? null : r.GetString(8),
        AuditJsonView.ForReader(r.IsDBNull(9) ? null : r.GetString(9), financeVisible));

    /// <summary>The open trash ids whose record lies in the account's scope (the same rule that guards restore and purge).</summary>
    public async Task<Guid[]> AllowedIdsAsync(AccessScope scope, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        var open = new List<(Guid Id, string Type, Guid EntityId)>();
        await using (var command = new NpgsqlCommand("SELECT id,entity_type,entity_id FROM trash_items WHERE restored_at IS NULL AND purged_at IS NULL;", connection))
        await using (var reader = await command.ExecuteReaderAsync(ct))
            while (await reader.ReadAsync(ct)) open.Add((reader.GetGuid(0), reader.GetString(1), reader.GetGuid(2)));
        var allowed = new List<Guid>();
        foreach (var item in open)
            if (ScopedEntityRules.Allows(scope, await EntityScopeTargets.ResolveAsync(connection, item.Type, item.EntityId, ct))) allowed.Add(item.Id);
        return [.. allowed];
    }
}
