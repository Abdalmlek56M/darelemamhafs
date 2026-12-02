using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>Reads the monthly collection sheet. The SQL is the legacy statement, unchanged.</summary>
public sealed class CollectionsRepository(NpgsqlDataSource dataSource)
{
    private const string Query = """
          SELECT ce.id,mc.id,s.id,s.student_code,s.full_name,c.id,c.name,COALESCE(t.full_name,''),ce.agreed_monthly_fee,
                 COALESCE(mc.amount_due,0),COALESCE(p.paid,0),mc.note,
                 CASE WHEN mc.id IS NULL THEN 'not-set' WHEN COALESCE(p.paid,0)>=mc.amount_due THEN 'paid' WHEN COALESCE(p.paid,0)>0 THEN 'partial' ELSE 'unpaid' END,
                 ce.starts_on,ce.ends_on,c.starts_on,COUNT(*) OVER() AS total
          FROM circle_enrollments ce JOIN students s ON s.id=ce.student_id JOIN circles c ON c.id=ce.circle_id LEFT JOIN teachers t ON t.id=c.teacher_id
          LEFT JOIN monthly_charges mc ON mc.enrollment_id=ce.id AND mc.billing_month=@month AND mc.is_trashed=FALSE AND mc.voided_at IS NULL
          LEFT JOIN LATERAL(SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE monthly_charge_id=mc.id AND is_trashed=FALSE AND voided_at IS NULL) p ON TRUE
          WHERE ce.is_trashed=FALSE AND s.is_trashed=FALSE AND c.is_trashed=FALSE AND (ce.status='active' OR mc.id IS NOT NULL) AND {{CIRCLE:c.id}} AND ce.starts_on<=(@month+INTERVAL '1 month - 1 day')::date AND (ce.ends_on IS NULL OR ce.ends_on>=@month) AND (c.starts_on<=(@month+INTERVAL '1 month - 1 day')::date OR mc.id IS NOT NULL)
          ORDER BY c.name,s.full_name,ce.id
          """;

    /// <summary>Rows visible to the principal for a month; <paramref name="paging"/> null returns all of them.</summary>
    public async Task<(CollectionRow[] Rows, long Total)> LoadAsync(
        ClaimsPrincipal principal, DateOnly month, PageRequest? paging, CancellationToken ct)
    {
        var sql = paging is null ? Query : Query + " LIMIT @take OFFSET @skip";
        await using var cmd = await ScopeSql.CommandAsync(dataSource, principal, sql, ct);
        cmd.Parameters.AddWithValue("month", month);
        if (paging is { } page)
        {
            cmd.Parameters.AddWithValue("take", page.PageSize);
            cmd.Parameters.AddWithValue("skip", page.Offset);
        }
        var rows = new List<CollectionRow>();
        long total = 0;
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            total = reader.ReadTotal();
            rows.Add(Map(reader, month));
        }
        return (rows.ToArray(), total);
    }

    private static CollectionRow Map(NpgsqlDataReader r, DateOnly month) => new(
        r.GetGuid(0), r.IsDBNull(1) ? null : r.GetGuid(1), r.GetGuid(2), r.GetString(3), r.GetString(4),
        r.GetGuid(5), r.GetString(6), r.GetString(7), r.GetDecimal(8), r.GetDecimal(9), r.GetDecimal(10),
        r.IsDBNull(11) ? null : r.GetString(11), r.GetString(12), month, r.GetFieldValue<DateOnly>(13),
        r.IsDBNull(14) ? null : r.GetFieldValue<DateOnly>(14), r.GetFieldValue<DateOnly>(15));
}
