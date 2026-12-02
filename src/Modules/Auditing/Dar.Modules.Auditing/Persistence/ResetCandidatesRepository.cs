using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Auditing.Contracts;
using Npgsql;

namespace Dar.Modules.Auditing.Persistence;

/// <summary>Reads reset candidates; a restricted account only gets rows of its circles and teachers.</summary>
public sealed class ResetCandidatesRepository(NpgsqlDataSource dataSource)
{
    private const string ScopeFilter = " AND (c.id = ANY(@scopeCircles) OR c.teacher_id = ANY(@scopeTeachers))";

    /// <summary>Every candidate of one kind in the screen's order (school-wide kinds are empty when restricted).</summary>
    public async Task<List<ResetCandidate>> ListAllAsync(ResetCandidateSource source, AccessScope scope, CancellationToken ct)
    {
        if (!scope.All && !source.CircleLinked) return [];
        var sql = scope.All ? $"{source.Sql} {source.OrderBy}" : $"{source.Sql}{ScopeFilter} {source.OrderBy}";
        await using var cmd = dataSource.CreateCommand(sql);
        BindScope(cmd, scope);
        var rows = new List<ResetCandidate>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) rows.Add(Map(reader));
        return rows;
    }

    /// <summary>One page of a kind, ordered by id so pages are stable.</summary>
    public async Task<(List<ResetCandidate> Rows, long Total)> PageAsync(
        ResetCandidateSource source, AccessScope scope, PageRequest paging, bool paged, CancellationToken ct)
    {
        var filter = scope.All ? "" : ScopeFilter;
        var query = $"SELECT q.*, COUNT(*) OVER() AS total FROM ({source.Sql}{filter}) q ORDER BY q.id";
        if (paged) query += " LIMIT @take OFFSET @skip";
        await using var cmd = dataSource.CreateCommand(query);
        BindScope(cmd, scope);
        if (paged)
        {
            cmd.Parameters.AddWithValue("take", paging.PageSize);
            cmd.Parameters.AddWithValue("skip", paging.Offset);
        }
        var rows = new List<ResetCandidate>();
        long total = 0;
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                rows.Add(Map(reader));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }

    private static void BindScope(NpgsqlCommand cmd, AccessScope scope)
    {
        if (scope.All) return;
        cmd.Parameters.AddWithValue("scopeCircles", scope.CircleIds);
        cmd.Parameters.AddWithValue("scopeTeachers", scope.TeacherIds);
    }

    private static ResetCandidate Map(NpgsqlDataReader reader) =>
        new(reader.GetGuid(0), reader.IsDBNull(1) ? "سجل" : reader.GetString(1));
}
