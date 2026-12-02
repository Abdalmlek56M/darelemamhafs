using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>What a month still needs for charge entry. The SQL is the legacy statements, unchanged.</summary>
public sealed class FinanceEntryOptionsRepository(NpgsqlDataSource dataSource)
{
    private const string EnrollmentsQuery = """
                SELECT ce.id,s.id,s.student_code,s.full_name,c.id,c.name,COALESCE(t.full_name,''),COUNT(*) OVER() AS total
                FROM circle_enrollments ce
                JOIN students s ON s.id=ce.student_id
                JOIN circles c ON c.id=ce.circle_id
                LEFT JOIN teachers t ON t.id=c.teacher_id
                WHERE ce.is_trashed=FALSE AND s.is_trashed=FALSE AND c.is_trashed=FALSE AND {{CIRCLE:c.id}}
                  AND ce.starts_on<=(@month+INTERVAL '1 month - 1 day')::date
                  AND (ce.ends_on IS NULL OR ce.ends_on>=@month)
                  AND public.dar_enrollment_has_active_day_in_month(ce.id,@month)
                  AND NOT EXISTS(SELECT 1 FROM monthly_charges existing_charge WHERE existing_charge.enrollment_id=ce.id AND existing_charge.billing_month=@month AND existing_charge.is_trashed=FALSE AND existing_charge.voided_at IS NULL)
                ORDER BY c.name,s.full_name,ce.id
                """;

    private const string ChargesQuery = """
                SELECT mc.id,s.student_code,s.full_name,c.name,mc.billing_month,COUNT(*) OVER() AS total
                FROM monthly_charges mc
                JOIN circle_enrollments ce ON ce.id=mc.enrollment_id
                JOIN students s ON s.id=ce.student_id
                JOIN circles c ON c.id=ce.circle_id
                WHERE mc.billing_month=@month AND mc.is_trashed=FALSE AND mc.voided_at IS NULL AND ce.is_trashed=FALSE
                  AND s.is_trashed=FALSE AND c.is_trashed=FALSE AND {{CIRCLE:c.id}}
                ORDER BY c.name,s.full_name,mc.id
                """;

    private const string CountsQuery = """
                SELECT (SELECT COUNT(*) FROM circle_enrollments ce
                          JOIN students s ON s.id=ce.student_id
                          JOIN circles c ON c.id=ce.circle_id
                          WHERE ce.is_trashed=FALSE AND s.is_trashed=FALSE AND c.is_trashed=FALSE AND {{CIRCLE:c.id}}
                            AND ce.starts_on<=(@month+INTERVAL '1 month - 1 day')::date
                            AND (ce.ends_on IS NULL OR ce.ends_on>=@month)
                            AND public.dar_enrollment_has_active_day_in_month(ce.id,@month)
                            AND NOT EXISTS(SELECT 1 FROM monthly_charges existing_charge WHERE existing_charge.enrollment_id=ce.id
                              AND existing_charge.billing_month=@month AND existing_charge.is_trashed=FALSE AND existing_charge.voided_at IS NULL)),
                       (SELECT COUNT(*) FROM monthly_charges mc
                          JOIN circle_enrollments ce ON ce.id=mc.enrollment_id
                          JOIN students s ON s.id=ce.student_id
                          JOIN circles c ON c.id=ce.circle_id
                          WHERE mc.billing_month=@month AND mc.is_trashed=FALSE AND mc.voided_at IS NULL
                            AND ce.is_trashed=FALSE AND s.is_trashed=FALSE AND c.is_trashed=FALSE AND {{CIRCLE:c.id}});
                """;

    public Task<(List<EnrollmentOption> Items, long Total)> EnrollmentsAsync(
        ClaimsPrincipal principal, DateOnly month, PageRequest? paging, CancellationToken ct) =>
        ReadAsync(principal, EnrollmentsQuery, month, paging, reader => new EnrollmentOption(
            reader.GetGuid(0), reader.GetGuid(1), reader.GetString(2), reader.GetString(3),
            reader.GetGuid(4), reader.GetString(5), reader.GetString(6)), ct);

    public Task<(List<ChargeOption> Items, long Total)> ChargesAsync(
        ClaimsPrincipal principal, DateOnly month, PageRequest? paging, CancellationToken ct) =>
        ReadAsync(principal, ChargesQuery, month, paging, reader => new ChargeOption(
            reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetString(3),
            reader.GetFieldValue<DateOnly>(4)), ct);

    /// <summary>How many enrollments still lack a charge and how many charges exist for the month.</summary>
    public async Task<(long Enrollments, long Charges)> CountsAsync(ClaimsPrincipal principal, DateOnly month, CancellationToken ct)
    {
        await using var cmd = await ScopeSql.CommandAsync(dataSource, principal, CountsQuery, ct);
        cmd.Parameters.AddWithValue("month", month);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        return (reader.GetInt64(0), reader.GetInt64(1));
    }

    private async Task<(List<T> Items, long Total)> ReadAsync<T>(
        ClaimsPrincipal principal, string query, DateOnly month, PageRequest? paging,
        Func<NpgsqlDataReader, T> map, CancellationToken ct)
    {
        var paged = paging is not null;
        var items = new List<T>();
        long total = 0;
        await using var cmd = await ScopeSql.CommandAsync(dataSource, principal, paged ? query + " LIMIT @take OFFSET @skip" : query, ct);
        cmd.Parameters.AddWithValue("month", month);
        if (paging is { } page)
        {
            cmd.Parameters.AddWithValue("take", page.PageSize);
            cmd.Parameters.AddWithValue("skip", page.Offset);
        }
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                items.Add(map(reader));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (items, total);
    }
}
