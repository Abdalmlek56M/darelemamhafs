using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;
using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>The saved student marks of a month, for the circles the principal may see. The SQL is the legacy statement, unchanged.</summary>
public sealed class StudentAttendanceReadRepository(NpgsqlDataSource dataSource)
{
    private const string Query = """
        SELECT sa.id,sa.schedule_slot_id,ce.id,s.id,s.student_code,s.full_name,c.id,c.name,
               c.teacher_id,COALESCE(t.full_name,''),sa.session_date,ss.starts_at,sa.status,sa.note,sa.marked_at,
               COUNT(*) OVER() AS total
        FROM student_attendance sa JOIN circle_enrollments ce ON ce.id=sa.enrollment_id
        JOIN students s ON s.id=ce.student_id JOIN circles c ON c.id=ce.circle_id
        JOIN circle_schedule_slots ss ON ss.id=sa.schedule_slot_id LEFT JOIN teachers t ON t.id=c.teacher_id
        WHERE sa.session_date>=@from AND sa.session_date<@to AND sa.is_trashed=FALSE
          AND ce.is_trashed=FALSE AND s.is_trashed=FALSE AND c.is_trashed=FALSE
          AND {{CIRCLE:c.id}}
        ORDER BY sa.session_date DESC,ss.starts_at DESC,c.name,s.full_name,sa.id
        """;

    public async Task<(List<StudentAttendanceRow> Rows, long Total)> ListAsync(
        DateOnly month, ClaimsPrincipal principal, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var command = await ScopeSql.CommandAsync(dataSource, principal, paged ? Query + " LIMIT @take OFFSET @skip" : Query, ct);
        command.Parameters.AddWithValue("from", month);
        command.Parameters.AddWithValue("to", month.AddMonths(1));
        if (paged) PagedRows.BindPage(command, paging);
        return await PagedRows.ReadAsync(command, paged, Map, ct);
    }

    private static StudentAttendanceRow Map(NpgsqlDataReader r) => new(
        r.GetGuid(0), r.GetGuid(1), r.GetGuid(2), r.GetGuid(3), r.GetString(4), r.GetString(5), r.GetGuid(6), r.GetString(7),
        r.IsDBNull(8) ? null : r.GetGuid(8), r.GetString(9), r.GetFieldValue<DateOnly>(10), r.GetFieldValue<TimeOnly>(11).ToString("HH:mm"),
        r.GetString(12), r.IsDBNull(13) ? null : r.GetString(13), r.GetFieldValue<DateTimeOffset>(14));
}
