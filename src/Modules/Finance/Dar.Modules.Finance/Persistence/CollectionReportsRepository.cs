using System.Text.Json;
using NpgsqlTypes;
using Dar.Common.Pagination;
using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>Saved collection reports. The SQL is the legacy statements, unchanged.</summary>
public sealed class CollectionReportsRepository(NpgsqlDataSource dataSource)
{
    private const string ListQuery = "SELECT id,title,billing_month,created_at,saved_by,COUNT(*) OVER() AS total FROM collection_reports WHERE is_trashed=FALSE AND (@month::date IS NULL OR billing_month=@month::date) ORDER BY created_at DESC,id DESC LIMIT @take OFFSET @skip;";

    /// <summary>Newest first. Without a page request the legacy cap of 100 rows applies.</summary>
    public async Task<(List<CollectionReportSummary> Items, long Total)> ListAsync(
        DateOnly? month, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand(ListQuery);
        cmd.Parameters.AddWithValue("take", paged ? paging.PageSize : 100);
        cmd.Parameters.AddWithValue("skip", paged ? paging.Offset : 0L);
        cmd.Parameters.AddWithValue("month", month.HasValue ? month.Value : DBNull.Value);
        var items = new List<CollectionReportSummary>();
        long total = 0;
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                items.Add(new CollectionReportSummary(
                    reader.GetGuid(0), reader.GetString(1), reader.GetFieldValue<DateOnly>(2),
                    reader.GetFieldValue<DateTimeOffset>(3), reader.IsDBNull(4) ? null : reader.GetGuid(4)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (items, total);
    }

    public async Task<CollectionReportDetail?> FindAsync(Guid id, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("SELECT id,title,billing_month,snapshot,created_at FROM collection_reports WHERE id=@id AND is_trashed=FALSE;");
        cmd.Parameters.AddWithValue("id", id);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        var snapshot = JsonDocument.Parse(reader.GetString(3)).RootElement.Clone();
        return new CollectionReportDetail(
            id, reader.GetString(1), reader.GetFieldValue<DateOnly>(2), snapshot, reader.GetFieldValue<DateTimeOffset>(4));
    }

    /// <summary>Saves a frozen copy of the collection sheet of a month (the snapshot is jsonb) and returns its id and time.</summary>
    public async Task<CreatedCollectionReport> InsertAsync(string title, DateOnly month, string snapshotJson, Guid actor, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("INSERT INTO collection_reports(title,billing_month,snapshot,saved_by) VALUES(@title,@month,@snapshot,@actor) RETURNING id,created_at;");
        cmd.Parameters.AddWithValue("title", title);
        cmd.Parameters.AddWithValue("month", month);
        cmd.Parameters.AddWithValue("snapshot", NpgsqlDbType.Jsonb, snapshotJson);
        cmd.Parameters.AddWithValue("actor", actor);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        return new CreatedCollectionReport(reader.GetGuid(0), title, month, reader.GetFieldValue<DateTimeOffset>(1));
    }
}
