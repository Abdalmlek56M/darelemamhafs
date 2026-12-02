using Dar.Common.Audit;
using Dar.Common.Pagination;
using Dar.Modules.Auditing.Contracts;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Auditing.Persistence;

/// <summary>Reads the append-only audit log. The SQL is the legacy statement, unchanged.</summary>
public sealed class AuditLogRepository(NpgsqlDataSource dataSource)
{
    private const string Query = """
        SELECT l.id,l.actor_user_id,COALESCE(l.actor_display_name,u.display_name,'حساب غير معروف'),l.action_code,l.entity_type,l.entity_id,l.occurred_at,l.details::text,l.before_data::text,l.after_data::text,l.can_restore,l.restored_at,COUNT(*) OVER() AS total
        FROM audit_log AS l LEFT JOIN app_users AS u ON u.id=l.actor_user_id
        WHERE (@month IS NULL OR ((l.occurred_at AT TIME ZONE 'Africa/Cairo') >= @month::date AND (l.occurred_at AT TIME ZONE 'Africa/Cairo') < (@month::date + INTERVAL '1 month')))
        ORDER BY l.occurred_at DESC,l.id DESC LIMIT @limit OFFSET @skip;
        """;

    /// <summary>Newest first; secrets are hidden and, without finance.read, money fields are blanked.</summary>
    public async Task<(List<AuditLogEntry> Rows, long Total)> ListAsync(
        DateOnly? month, long take, long skip, PageRequest paging, bool paged, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand(Query);
        var monthParameter = cmd.Parameters.Add("month", NpgsqlDbType.Date);
        monthParameter.Value = month.HasValue ? month.Value : DBNull.Value;
        cmd.Parameters.AddWithValue("limit", take);
        cmd.Parameters.AddWithValue("skip", skip);
        var rows = new List<AuditLogEntry>();
        long total = 0;
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                rows.Add(Map(reader, financeVisible));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }

    private static AuditLogEntry Map(NpgsqlDataReader r, bool financeVisible) => new(
        r.GetInt64(0), r.IsDBNull(1) ? null : r.GetGuid(1), r.GetString(2), r.GetString(3), r.GetString(4),
        r.IsDBNull(5) ? null : r.GetGuid(5), r.GetFieldValue<DateTimeOffset>(6),
        AuditJsonView.ForReader(r.IsDBNull(7) ? null : r.GetString(7), financeVisible),
        AuditJsonView.ForReader(r.IsDBNull(8) ? null : r.GetString(8), financeVisible),
        AuditJsonView.ForReader(r.IsDBNull(9) ? null : r.GetString(9), financeVisible),
        r.GetBoolean(10), r.IsDBNull(11) ? null : r.GetFieldValue<DateTimeOffset>(11));
}
