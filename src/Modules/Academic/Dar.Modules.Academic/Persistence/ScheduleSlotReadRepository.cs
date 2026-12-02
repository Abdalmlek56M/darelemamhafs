using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;
using Npgsql;

namespace Dar.Modules.Academic.Persistence;

/// <summary>Weekly slots of the circles the principal may see. The SQL is the legacy statement, unchanged.</summary>
public sealed class ScheduleSlotReadRepository(NpgsqlDataSource dataSource)
{
    // A slot that was switched off stays listed while attendance was recorded on it.
    private const string Query = """
        SELECT ss.id,ss.circle_id,c.name,c.teacher_id,COALESCE(t.full_name,''),ss.day_of_week,ss.starts_at,ss.duration_minutes,ss.is_active,c.is_active,
               COUNT(*) OVER() AS total
        FROM circle_schedule_slots ss JOIN circles c ON c.id=ss.circle_id
        LEFT JOIN teachers t ON t.id=c.teacher_id
        WHERE ss.is_trashed=FALSE AND c.is_trashed=FALSE AND {{CIRCLE:c.id}}
          AND (ss.is_active=TRUE OR EXISTS(SELECT 1 FROM teacher_attendance ta WHERE ta.schedule_slot_id=ss.id AND ta.is_trashed=FALSE)
            OR EXISTS(SELECT 1 FROM student_attendance sa WHERE sa.schedule_slot_id=ss.id AND sa.is_trashed=FALSE))
        ORDER BY ss.is_active DESC,ss.day_of_week,ss.starts_at,c.name,ss.id
        """;

    public async Task<(List<ScheduleSlotRow> Rows, long Total)> ListAsync(
        ClaimsPrincipal principal, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var cmd = await ScopeSql.CommandAsync(dataSource, principal, paged ? Query + " LIMIT @take OFFSET @skip" : Query, ct);
        if (paged)
        {
            cmd.Parameters.AddWithValue("take", paging.PageSize);
            cmd.Parameters.AddWithValue("skip", paging.Offset);
        }
        var rows = new List<ScheduleSlotRow>();
        long total = 0;
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                total = r.ReadTotal();
                rows.Add(new ScheduleSlotRow(
                    r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.IsDBNull(3) ? null : r.GetGuid(3), r.GetString(4),
                    r.GetInt16(5), r.GetFieldValue<TimeOnly>(6).ToString("HH:mm"), r.GetInt32(7), r.GetBoolean(8), r.GetBoolean(9)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }
}
