using Npgsql;

namespace Dar.Common.Pagination;

/// <summary>
/// Reads a list query that carries <c>COUNT(*) OVER() AS total</c>: maps each row, remembers the total and, when a
/// page was asked for and came back empty, runs the query once more on the first row to learn the real total.
/// </summary>
public static class PagedRows
{
    public static void BindPage(NpgsqlCommand command, PageRequest paging)
    {
        command.Parameters.AddWithValue("take", paging.PageSize);
        command.Parameters.AddWithValue("skip", paging.Offset);
    }

    public static async Task<(List<T> Rows, long Total)> ReadAsync<T>(
        NpgsqlCommand command, bool paged, Func<NpgsqlDataReader, T> map, CancellationToken ct)
    {
        var rows = new List<T>();
        long total = 0;
        await using (var reader = await command.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                rows.Add(map(reader));
            }
        }
        return (rows, await PaginationRules.EnsureTotalAsync(command, total, paged, ct));
    }
}
