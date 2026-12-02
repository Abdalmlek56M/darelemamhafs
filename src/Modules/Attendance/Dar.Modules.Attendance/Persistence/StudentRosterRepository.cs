using Dar.Common.Pagination;
using Dar.Modules.Attendance.Contracts;
using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>
/// The students of one slot on one date with their saved mark and whether the enrollment allows a mark that day
/// (circle start, enrollment period and lifecycle status on the date). The SQL is the legacy statement, unchanged.
/// </summary>
public sealed class StudentRosterRepository(NpgsqlDataSource dataSource)
{
    private const string Query = """
        WITH candidates AS (
            SELECT ce.id AS enrollment_id, s.id AS student_id, s.student_code, s.full_name,
                   sa.status, sa.note,
                   (ce.starts_on<=@date AND (ce.ends_on IS NULL OR ce.ends_on>=@date)
                     AND attendance_circle.starts_on<=@date
                     AND public.dar_enrollment_is_attendance_eligible_on_date(ce.id,@date)) AS eligible_for_date,
                   CASE
                     WHEN attendance_circle.starts_on>@date THEN 'before-circle-start'
                     WHEN ce.starts_on>@date THEN 'before-enrollment-start'
                     WHEN ce.ends_on IS NOT NULL AND @date>ce.ends_on THEN 'after-enrollment-end'
                     WHEN COALESCE(lifecycle.status_at_date, CASE WHEN ce.ends_on IS NOT NULL
                          AND @date>ce.ends_on THEN 'ended' WHEN ce.status='paused'
                          AND @date>=CURRENT_DATE THEN 'paused' ELSE 'active' END)='paused' THEN 'paused'
                     WHEN NOT public.dar_enrollment_is_attendance_eligible_on_date(ce.id,@date)
                       THEN 'not-active-on-date'
                     ELSE NULL
                   END AS eligibility_reason,
                   ce.starts_on, ce.ends_on,
                   COALESCE(lifecycle.status_at_date, CASE WHEN ce.ends_on IS NOT NULL
                     AND @date>ce.ends_on THEN 'ended' WHEN ce.status='paused'
                     AND @date>=CURRENT_DATE THEN 'paused' ELSE 'active' END) AS enrollment_status_at_date,
                   ROW_NUMBER() OVER (
                     PARTITION BY s.id
                     ORDER BY (sa.id IS NOT NULL) DESC,
                              (ce.starts_on<=@date AND (ce.ends_on IS NULL OR ce.ends_on>=@date)
                                AND attendance_circle.starts_on<=@date
                                AND public.dar_enrollment_is_attendance_eligible_on_date(ce.id,@date)) DESC,
                              (ce.status='active') DESC, ce.starts_on DESC, ce.created_at DESC, ce.id DESC
                   ) AS student_row
                FROM circle_schedule_slots ss
                JOIN circle_enrollments ce ON ce.circle_id=ss.circle_id AND ce.is_trashed=FALSE
                JOIN circles attendance_circle ON attendance_circle.id=ss.circle_id
                  AND attendance_circle.is_trashed=FALSE
                JOIN students s ON s.id=ce.student_id AND s.is_trashed=FALSE
                LEFT JOIN student_attendance sa ON sa.enrollment_id=ce.id AND sa.schedule_slot_id=ss.id
                  AND sa.session_date=@date AND sa.is_trashed=FALSE
                LEFT JOIN LATERAL (
                    SELECT public.dar_enrollment_status_at_date(ce.id,@date) AS status_at_date
                ) lifecycle ON TRUE
                WHERE ss.id=@slot AND ss.is_trashed=FALSE
            )
            SELECT enrollment_id,student_id,student_code,full_name,status,note,eligible_for_date,
                   eligibility_reason,starts_on,ends_on,enrollment_status_at_date,
                   COUNT(*) OVER() AS total
            FROM candidates WHERE student_row=1
            ORDER BY eligible_for_date DESC,full_name,student_id
        """;

    public async Task<(List<RosterStudent> Rows, long Total)> ListAsync(
        Guid slotId, DateOnly date, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand(paged ? Query + " LIMIT @take OFFSET @skip" : Query);
        command.Parameters.AddWithValue("slot", slotId);
        command.Parameters.AddWithValue("date", date);
        if (paged) PagedRows.BindPage(command, paging);
        return await PagedRows.ReadAsync(command, paged, Map, ct);
    }

    private static RosterStudent Map(NpgsqlDataReader r) => new(
        r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetString(3), r.IsDBNull(4) ? null : r.GetString(4),
        r.IsDBNull(5) ? null : r.GetString(5), r.GetBoolean(6), r.IsDBNull(7) ? null : r.GetString(7),
        r.GetFieldValue<DateOnly>(8), r.IsDBNull(9) ? null : r.GetFieldValue<DateOnly>(9), r.GetString(10));
}
