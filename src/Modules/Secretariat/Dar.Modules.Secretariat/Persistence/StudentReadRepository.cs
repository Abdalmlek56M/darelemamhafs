using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Common.Search;
using Dar.Modules.Secretariat.Contracts;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Secretariat.Persistence;

/// <summary>What the student list filters on; blank values mean "no filter".</summary>
public readonly record struct StudentFilter(string? Search, string? Status)
{
    public string Term => (Search ?? string.Empty).Trim();
    public string StatusValue => (Status ?? string.Empty).Trim();
}

/// <summary>
/// Reads students with their circle names and this month's money, for the list and the single record.
/// The statement is the set-based legacy list: filter and count once, page first, then aggregate the
/// circles and the month's charges per page row.
/// </summary>
public sealed class StudentReadRepository(NpgsqlDataSource dataSource)
{
    private const string Query = """
        WITH filtered AS (
            SELECT s.id, s.student_code, s.full_name, s.age_years, s.phone, s.guardian_name, s.guardian_phone,
                   s.joined_on, s.status, s.notes, s.created_at, s.updated_at, s.gender, s.guardian_gender
            FROM students s
            WHERE s.is_trashed=FALSE
              AND (@search = '' OR s.full_name ILIKE @like OR s.student_code ILIKE @like OR COALESCE(s.phone,'') ILIKE @like
                   OR COALESCE(s.guardian_name,'') ILIKE @like OR COALESCE(s.guardian_phone,'') ILIKE @like)
              AND (@status = '' OR s.status = @status)
              AND {{STUDENT_SCOPE}}
              AND (@only::uuid IS NULL OR s.id = @only)
        ),
        counted AS (SELECT count(*) AS n FROM filtered),
        page AS (
            SELECT * FROM filtered
            ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1
                     WHEN 'withdrawn' THEN 2 ELSE 3 END, full_name, id
            LIMIT @take OFFSET @skip
        )
        SELECT p.id, p.student_code, p.full_name, p.age_years, p.phone, p.guardian_name, p.guardian_phone,
               p.joined_on, p.status, p.notes, p.created_at, p.updated_at,
               COALESCE(circles.circle_names, ''),
               COALESCE(fin.amount_due, 0),
               COALESCE(fin.paid, 0),
               CASE
                 WHEN fin.charge_count = 0 THEN 'not-set'
                 WHEN COALESCE(fin.paid, 0) >= COALESCE(fin.amount_due, 0) THEN 'paid'
                 WHEN COALESCE(fin.paid, 0) > 0 THEN 'partial'
                 ELSE 'unpaid'
               END,
               p.gender, p.guardian_gender,
               counted.n AS total
        FROM page p
        CROSS JOIN counted
        LEFT JOIN LATERAL (
            SELECT string_agg(circle.name, '، ' ORDER BY circle.name) AS circle_names
            FROM circle_enrollments ce
            JOIN circles circle ON circle.id = ce.circle_id
            WHERE ce.student_id = p.id AND ce.status='active' AND ce.is_trashed=FALSE
              AND circle.is_active=TRUE AND circle.is_trashed=FALSE
        ) circles ON TRUE
        LEFT JOIN LATERAL (
            SELECT SUM(monthly_charge.amount_due) AS amount_due,
                   SUM(COALESCE(payment.paid, 0)) AS paid,
                   COUNT(monthly_charge.id) AS charge_count
            FROM circle_enrollments ce
            JOIN monthly_charges monthly_charge
              ON monthly_charge.enrollment_id = ce.id
             AND monthly_charge.billing_month = date_trunc('month', CURRENT_DATE)::date
             AND monthly_charge.is_trashed=FALSE
             AND monthly_charge.voided_at IS NULL
            LEFT JOIN LATERAL (
                SELECT SUM(p.amount) AS paid
                FROM payments p
                WHERE p.monthly_charge_id = monthly_charge.id
                  AND p.is_trashed=FALSE AND p.voided_at IS NULL
            ) payment ON TRUE
            WHERE ce.student_id = p.id AND ce.is_trashed=FALSE
        ) fin ON TRUE
        """;

    /// <summary>One page (or all rows when <paramref name="paged"/> is false) of the students the principal may see.</summary>
    public async Task<(List<AdminStudent> Rows, long Total)> ListAsync(
        ClaimsPrincipal principal, StudentFilter filter, PageRequest paging, bool paged, bool financeVisible, CancellationToken ct)
    {
        var scope = await ScopeSql.LoadAsync(dataSource, principal, ct);
        await using var cmd = dataSource.CreateCommand(Query.Replace("{{STUDENT_SCOPE}}", ScopeSql.StudentVisible("s.id")));
        ScopeSql.Bind(cmd, scope);
        BindFilter(cmd, filter, only: null);
        // LIMIT @take must exist even when the client did not ask for pagination: a NULL LIMIT is LIMIT ALL.
        cmd.Parameters.Add(new NpgsqlParameter("take", NpgsqlDbType.Bigint) { Value = paged ? paging.PageSize : DBNull.Value });
        cmd.Parameters.Add(new NpgsqlParameter("skip", NpgsqlDbType.Bigint) { Value = paged ? paging.Offset : 0L });
        var (rows, total) = await ReadAsync(cmd, financeVisible, ct);
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }

    /// <summary>One live student by id, or null. The caller has already applied the scope rule.</summary>
    public Task<AdminStudent?> FindAsync(Guid id, bool financeVisible, CancellationToken ct) =>
        FindAsync(id, financeVisible, scope: null, ct);

    /// <summary>One live student by id inside the principal's scope, or null (outside the scope reads as missing).</summary>
    public async Task<AdminStudent?> FindVisibleAsync(ClaimsPrincipal principal, Guid id, bool financeVisible, CancellationToken ct) =>
        await FindAsync(id, financeVisible, await ScopeSql.LoadAsync(dataSource, principal, ct), ct);

    private async Task<AdminStudent?> FindAsync(Guid id, bool financeVisible, AccessScope? scope, CancellationToken ct)
    {
        var visible = scope is null ? "TRUE" : ScopeSql.StudentVisible("s.id");
        await using var cmd = dataSource.CreateCommand(Query.Replace("{{STUDENT_SCOPE}}", visible));
        if (scope is not null) ScopeSql.Bind(cmd, scope);
        BindFilter(cmd, default, id);
        cmd.Parameters.Add(new NpgsqlParameter("take", NpgsqlDbType.Bigint) { Value = DBNull.Value });
        cmd.Parameters.Add(new NpgsqlParameter("skip", NpgsqlDbType.Bigint) { Value = 0L });
        var (rows, _) = await ReadAsync(cmd, financeVisible, ct);
        return rows.Count == 0 ? null : rows[0];
    }

    private static void BindFilter(NpgsqlCommand cmd, StudentFilter filter, Guid? only)
    {
        cmd.Parameters.AddWithValue("search", filter.Term);
        // The raw term is still needed for the empty-search guard; the LIKE pattern escapes %, _ and \.
        cmd.Parameters.AddWithValue("like", SqlSearchPattern.Contains(filter.Term));
        cmd.Parameters.AddWithValue("status", filter.StatusValue);
        cmd.Parameters.Add(new NpgsqlParameter("only", NpgsqlDbType.Uuid) { Value = only.HasValue ? only.Value : DBNull.Value });
    }

    private static async Task<(List<AdminStudent> Rows, long Total)> ReadAsync(NpgsqlCommand cmd, bool financeVisible, CancellationToken ct)
    {
        var rows = new List<AdminStudent>();
        long total = 0;
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            total = reader.ReadTotal();
            rows.Add(Map(reader, financeVisible));
        }
        return (rows, total);
    }

    private static AdminStudent Map(NpgsqlDataReader r, bool financeVisible) => new(
        r.GetGuid(0), r.GetString(1), r.GetString(2), r.IsDBNull(3) ? null : r.GetInt32(3),
        r.IsDBNull(4) ? null : r.GetString(4), r.IsDBNull(5) ? null : r.GetString(5), r.IsDBNull(6) ? null : r.GetString(6),
        r.GetFieldValue<DateOnly>(7), r.GetString(8), r.IsDBNull(9) ? null : r.GetString(9),
        r.GetFieldValue<DateTimeOffset>(10), r.GetFieldValue<DateTimeOffset>(11), r.GetString(12),
        financeVisible ? r.GetDecimal(13) : null, financeVisible ? r.GetDecimal(14) : null,
        financeVisible ? r.GetString(15) : null, r.IsDBNull(16) ? null : r.GetString(16), r.IsDBNull(17) ? null : r.GetString(17));
}
