using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>Charges that differ from the agreed fee. The SQL is the legacy statement, unchanged.</summary>
public sealed class ChargeAuditRepository(NpgsqlDataSource dataSource)
{
    private const string Query = """
        SELECT mc.id, ce.id, s.full_name, s.student_code, c.name,
               mc.amount_due, ce.agreed_monthly_fee, COALESCE(p.paid,0) AS paid,
               COUNT(*) OVER() AS total
        FROM monthly_charges mc
        JOIN circle_enrollments ce ON ce.id=mc.enrollment_id AND ce.is_trashed=FALSE
        JOIN students s ON s.id=ce.student_id AND s.is_trashed=FALSE
        JOIN circles c ON c.id=ce.circle_id AND c.is_trashed=FALSE
        LEFT JOIN (
            SELECT monthly_charge_id, SUM(amount) AS paid
            FROM payments WHERE is_trashed=FALSE AND voided_at IS NULL GROUP BY monthly_charge_id
        ) p ON p.monthly_charge_id=mc.id
        WHERE mc.billing_month=@month AND mc.is_trashed=FALSE AND mc.voided_at IS NULL
          AND mc.amount_due <> ce.agreed_monthly_fee AND {{CIRCLE:c.id}}
        ORDER BY c.name, s.full_name, mc.id
        """;

    public async Task<(List<ChargeAuditRow> Rows, long Total)> ListAsync(
        ClaimsPrincipal principal, DateOnly month, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var cmd = await ScopeSql.CommandAsync(dataSource, principal, paged ? Query + " LIMIT @take OFFSET @skip" : Query, ct);
        cmd.Parameters.AddWithValue("month", month);
        if (paged)
        {
            cmd.Parameters.AddWithValue("take", paging.PageSize);
            cmd.Parameters.AddWithValue("skip", paging.Offset);
        }
        var rows = new List<ChargeAuditRow>();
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

    private static ChargeAuditRow Map(NpgsqlDataReader r)
    {
        var amountDue = r.GetDecimal(5);
        var agreedFee = r.GetDecimal(6);
        var paid = r.GetDecimal(7);
        return new ChargeAuditRow(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetString(3), r.GetString(4),
            amountDue, agreedFee, paid, agreedFee - amountDue, Money.Balance(agreedFee, paid));
    }
}
