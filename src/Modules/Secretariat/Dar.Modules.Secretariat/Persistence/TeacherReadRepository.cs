using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Secretariat.Contracts;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Secretariat.Persistence;

/// <summary>Reads teachers with their circle names, for the list and the single record.</summary>
public sealed class TeacherReadRepository(NpgsqlDataSource dataSource)
{
    // The circle names and the circle count come from one LEFT JOIN LATERAL aggregate.
    private const string Query = """
        SELECT t.id,t.teacher_code,t.full_name,t.phone,t.hourly_rate,t.status,t.notes,t.created_at,t.updated_at,
               circles.circle_names AS circle_names,
               circles.circle_count AS circle_count,
               t.gender,
               COUNT(*) OVER() AS total
        FROM teachers t
        LEFT JOIN LATERAL (
            SELECT COALESCE(string_agg(c.name,'، ' ORDER BY c.name), '') AS circle_names,
                   COUNT(*) AS circle_count
            FROM circles c WHERE c.teacher_id=t.id AND c.is_trashed=FALSE
        ) circles ON TRUE
        WHERE t.is_trashed=FALSE AND {{TEACHER:t.id}}
          AND (@search = '' OR t.full_name ILIKE @like OR t.teacher_code ILIKE @like OR COALESCE(t.phone,'') ILIKE @like)
          AND (@status = '' OR t.status = @status)
          AND (@only::uuid IS NULL OR t.id = @only)
        ORDER BY CASE t.status WHEN 'active' THEN 0 WHEN 'inactive' THEN 1 ELSE 2 END,t.full_name,t.id
        """;

    public async Task<(List<AdminTeacher> Rows, long Total)> ListAsync(
        ClaimsPrincipal principal, string? search, string? status, PageRequest paging, bool paged, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = await ScopeSql.CommandAsync(dataSource, principal, paged ? Query + " LIMIT @take OFFSET @skip" : Query, ct);
        var term = (search ?? string.Empty).Trim();
        cmd.Parameters.AddWithValue("search", term);
        cmd.Parameters.AddWithValue("like", $"%{term}%");
        cmd.Parameters.AddWithValue("status", (status ?? string.Empty).Trim());
        cmd.Parameters.Add(new NpgsqlParameter("only", NpgsqlDbType.Uuid) { Value = DBNull.Value });
        if (paged)
        {
            cmd.Parameters.AddWithValue("take", paging.PageSize);
            cmd.Parameters.AddWithValue("skip", paging.Offset);
        }
        var (rows, total) = await ReadAsync(cmd, financeVisible, ct);
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }

    /// <summary>One live teacher by id, or null. The caller has already applied the scope rule.</summary>
    public async Task<AdminTeacher?> FindAsync(Guid id, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand(ScopeSql.Apply(Query));
        ScopeSql.Bind(cmd, AccessScope.AllScope);
        cmd.Parameters.AddWithValue("search", string.Empty);
        cmd.Parameters.AddWithValue("like", "%%");
        cmd.Parameters.AddWithValue("status", string.Empty);
        cmd.Parameters.Add(new NpgsqlParameter("only", NpgsqlDbType.Uuid) { Value = id });
        var (rows, _) = await ReadAsync(cmd, financeVisible, ct);
        return rows.Count == 0 ? null : rows[0];
    }

    private static async Task<(List<AdminTeacher> Rows, long Total)> ReadAsync(NpgsqlCommand cmd, bool financeVisible, CancellationToken ct)
    {
        var rows = new List<AdminTeacher>();
        long total = 0;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            total = r.ReadTotal();
            rows.Add(new AdminTeacher(
                r.GetGuid(0), r.GetString(1), r.GetString(2), r.IsDBNull(3) ? null : r.GetString(3),
                financeVisible ? r.GetDecimal(4) : null, r.GetString(5), r.IsDBNull(6) ? null : r.GetString(6),
                r.GetFieldValue<DateTimeOffset>(7), r.GetFieldValue<DateTimeOffset>(8), r.GetString(9), r.GetInt64(10),
                r.IsDBNull(11) ? null : r.GetString(11)));
        }
        return (rows, total);
    }
}
