using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;
using Npgsql;

namespace Dar.Modules.Academic.Persistence;

/// <summary>Reads circles and their enrollments. The SQL is the legacy statements, unchanged.</summary>
public sealed class CircleReadRepository(NpgsqlDataSource dataSource)
{
    // The per-row active-student COUNT is one LEFT JOIN LATERAL aggregate.
    private const string ListQuery = """
        SELECT c.id,c.circle_code,c.name,c.teacher_id,COALESCE(t.full_name,''),c.monthly_fee,c.schedule_text,c.is_active,c.created_at,c.updated_at,
               active_students.student_count AS active_student_count,c.starts_on,c.circle_type,c.is_children,c.audience_gender,
               COUNT(*) OVER() AS total
        FROM circles c
        LEFT JOIN teachers t ON t.id=c.teacher_id
        LEFT JOIN LATERAL (
            SELECT COUNT(*) AS student_count
            FROM circle_enrollments ce
            WHERE ce.circle_id=c.id AND ce.status='active' AND ce.is_trashed=FALSE
        ) active_students ON TRUE
        WHERE c.is_trashed=FALSE AND {{CIRCLE:c.id}}
          AND (@search = '' OR c.name ILIKE @like OR COALESCE(c.circle_code,'') ILIKE @like OR COALESCE(t.full_name,'') ILIKE @like)
        ORDER BY c.is_active DESC,c.starts_on,c.name,c.id
        """;

    private const string StudentsQuery = """
        SELECT ce.id,ce.student_id,s.student_code,s.full_name,s.age_years,ce.starts_on,ce.ends_on,ce.status,ce.agreed_monthly_fee,
               COALESCE(mc.amount_due,0),COALESCE(pay.paid,0),mc.id,COUNT(*) OVER() AS total
        FROM circle_enrollments ce JOIN students s ON s.id=ce.student_id
        LEFT JOIN monthly_charges mc ON mc.enrollment_id=ce.id AND mc.billing_month=date_trunc('month',CURRENT_DATE)::date AND mc.is_trashed=FALSE
        LEFT JOIN LATERAL(SELECT COALESCE(SUM(amount),0) paid FROM payments WHERE monthly_charge_id=mc.id AND is_trashed=FALSE AND voided_at IS NULL) pay ON TRUE
        WHERE ce.circle_id=@id AND ce.is_trashed=FALSE AND s.is_trashed=FALSE AND EXISTS(SELECT 1 FROM circles active_circle WHERE active_circle.id=ce.circle_id AND active_circle.is_trashed=FALSE)
        ORDER BY CASE ce.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,s.full_name,ce.id
        """;

    private const string FindQuery = "SELECT c.id,c.circle_code,c.name,c.teacher_id,COALESCE(t.full_name,''),c.monthly_fee,c.schedule_text,c.is_active,c.created_at,c.updated_at,(SELECT COUNT(*) FROM circle_enrollments ce WHERE ce.circle_id=c.id AND ce.status='active' AND ce.is_trashed=FALSE),c.starts_on,c.circle_type,c.is_children,c.audience_gender FROM circles c LEFT JOIN teachers t ON t.id=c.teacher_id WHERE c.id=@id AND c.is_trashed=FALSE;";

    public async Task<(List<AdminCircle> Rows, long Total)> ListAsync(
        ClaimsPrincipal principal, string? search, PageRequest paging, bool paged, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = await ScopeSql.CommandAsync(dataSource, principal, paged ? ListQuery + " LIMIT @take OFFSET @skip" : ListQuery, ct);
        var term = (search ?? string.Empty).Trim();
        cmd.Parameters.AddWithValue("search", term);
        cmd.Parameters.AddWithValue("like", $"%{term}%");
        if (paged) BindPage(cmd, paging);
        var rows = new List<AdminCircle>();
        long total = 0;
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                total = r.ReadTotal();
                rows.Add(ReadRow(r, financeVisible));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }

    /// <summary>One live circle as the admin screens read it (the answer of a circle save), or null.</summary>
    public async Task<AdminCircle?> FindAsync(Guid id, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand(FindQuery);
        cmd.Parameters.AddWithValue("id", id);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        return await r.ReadAsync(ct) ? ReadRow(r, financeVisible) : null;
    }

    public async Task<(List<CircleStudent> Rows, long Total)> StudentsAsync(
        Guid circleId, PageRequest paging, bool paged, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand(paged ? StudentsQuery + " LIMIT @take OFFSET @skip" : StudentsQuery);
        cmd.Parameters.AddWithValue("id", circleId);
        if (paged) BindPage(cmd, paging);
        var rows = new List<CircleStudent>();
        long total = 0;
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                total = r.ReadTotal();
                rows.Add(new CircleStudent(
                    r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetString(3), r.IsDBNull(4) ? null : r.GetInt32(4),
                    r.GetFieldValue<DateOnly>(5), r.IsDBNull(6) ? null : r.GetFieldValue<DateOnly>(6), r.GetString(7),
                    financeVisible ? r.GetDecimal(8) : null, financeVisible ? r.GetDecimal(9) : null,
                    financeVisible ? r.GetDecimal(10) : null, r.IsDBNull(11) ? null : r.GetGuid(11)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }

    private static AdminCircle ReadRow(NpgsqlDataReader r, bool financeVisible) => new(
        r.GetGuid(0), r.GetString(1), r.GetString(2), r.IsDBNull(3) ? null : r.GetGuid(3), r.GetString(4),
        financeVisible ? r.GetDecimal(5) : null, r.IsDBNull(6) ? null : r.GetString(6), r.GetBoolean(7),
        r.GetFieldValue<DateTimeOffset>(8), r.GetFieldValue<DateTimeOffset>(9), r.GetInt64(10),
        r.GetFieldValue<DateOnly>(11), r.GetString(12), r.GetBoolean(13),
        r.IsDBNull(14) ? null : r.GetString(14));

    private static void BindPage(NpgsqlCommand cmd, PageRequest paging)
    {
        cmd.Parameters.AddWithValue("take", paging.PageSize);
        cmd.Parameters.AddWithValue("skip", paging.Offset);
    }
}
