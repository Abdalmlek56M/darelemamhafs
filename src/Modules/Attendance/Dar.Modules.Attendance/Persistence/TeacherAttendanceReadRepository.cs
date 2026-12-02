using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;
using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>The teacher attendance rows of a month for the circles the principal may see. The SQL is the legacy statement, unchanged.</summary>
public sealed class TeacherAttendanceReadRepository(NpgsqlDataSource dataSource)
{
    private const string Query = """
        SELECT a.id,a.schedule_slot_id,a.circle_id,c.name,a.teacher_id,t.full_name,a.session_date,a.scheduled_start,
               a.duration_minutes,a.status,a.hourly_rate_snapshot,a.payable_amount,a.note,a.marked_at,
               COUNT(*) OVER() AS total
        FROM teacher_attendance a JOIN circles c ON c.id=a.circle_id JOIN teachers t ON t.id=a.teacher_id
        WHERE a.session_date>=@from AND a.session_date<@to AND a.is_trashed=FALSE AND c.is_trashed=FALSE
          AND {{CIRCLE:c.id}}
        ORDER BY a.session_date DESC,a.scheduled_start DESC,t.full_name,a.id
        """;

    public async Task<(List<TeacherAttendanceRow> Rows, long Total)> ListAsync(
        DateOnly month, ClaimsPrincipal principal, PageRequest paging, bool paged, CancellationToken ct)
    {
        var financeVisible = FinanceAccess.CanRead(principal);
        await using var command = await ScopeSql.CommandAsync(dataSource, principal, paged ? Query + " LIMIT @take OFFSET @skip" : Query, ct);
        command.Parameters.AddWithValue("from", month);
        command.Parameters.AddWithValue("to", month.AddMonths(1));
        if (paged) PagedRows.BindPage(command, paging);
        return await PagedRows.ReadAsync(command, paged, r => Map(r, financeVisible), ct);
    }

    private static TeacherAttendanceRow Map(NpgsqlDataReader r, bool financeVisible) => new(
        r.GetGuid(0), r.IsDBNull(1) ? null : r.GetGuid(1), r.GetGuid(2), r.GetString(3), r.GetGuid(4), r.GetString(5),
        r.GetFieldValue<DateOnly>(6), r.GetFieldValue<TimeOnly>(7).ToString("HH:mm"), r.GetInt32(8), r.GetString(9),
        financeVisible ? r.GetDecimal(10) : null, financeVisible ? r.GetDecimal(11) : null,
        r.IsDBNull(12) ? null : r.GetString(12), r.GetFieldValue<DateTimeOffset>(13));
}
