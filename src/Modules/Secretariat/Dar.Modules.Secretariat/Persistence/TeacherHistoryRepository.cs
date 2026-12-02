using Dar.Common.Pagination;
using Dar.Modules.Secretariat.Contracts;
using Npgsql;

namespace Dar.Modules.Secretariat.Persistence;

/// <summary>The sections of a teacher's history. The SQL is the legacy statements, unchanged.</summary>
public sealed class TeacherHistoryRepository(NpgsqlDataSource dataSource)
{
    private const string NotesQuery = "SELECT n.id,n.note_text,n.created_at,COALESCE(u.display_name,'') FROM teacher_notes n LEFT JOIN app_users u ON u.id=n.created_by WHERE n.teacher_id=@teacher AND n.is_trashed=FALSE ORDER BY n.created_at DESC;";

    private const string CirclesQuery = """
        SELECT c.id,c.circle_code,c.name,c.monthly_fee,c.is_active,
               (SELECT COUNT(*) FROM circle_enrollments ce WHERE ce.circle_id=c.id AND ce.status='active' AND ce.is_trashed=FALSE) AS active_student_count
        FROM circles c WHERE c.teacher_id=@teacher AND c.is_trashed=FALSE ORDER BY c.is_active DESC,c.name;
        """;

    private const string SlotsQuery = """
        SELECT ss.id,ss.circle_id,c.name,ss.day_of_week,ss.starts_at,ss.duration_minutes,ss.is_active
        FROM circle_schedule_slots ss JOIN circles c ON c.id=ss.circle_id
        WHERE c.teacher_id=@teacher AND c.is_trashed=FALSE AND ss.is_trashed=FALSE
        ORDER BY ss.is_active DESC,ss.day_of_week,ss.starts_at;
        """;

    private const string AttendanceQuery = """
        SELECT a.id,a.session_date,COALESCE(c.name,'حلقة غير متاحة'),a.scheduled_start,a.duration_minutes,a.status,
               a.hourly_rate_snapshot,a.payable_amount,a.note,a.marked_at,
               CASE WHEN a.status='present' THEN (SELECT COUNT(DISTINCT ce.student_id) FROM student_attendance sa JOIN circle_enrollments ce ON ce.id=sa.enrollment_id WHERE sa.schedule_slot_id=a.schedule_slot_id
                  AND sa.session_date=a.session_date AND sa.status='present' AND sa.is_trashed=FALSE AND ce.is_trashed=FALSE) ELSE 0 END AS present_students_count, a.schedule_slot_id,
               COUNT(*) OVER() AS total
        FROM teacher_attendance a LEFT JOIN circles c ON c.id=a.circle_id
        WHERE a.teacher_id=@teacher AND a.is_trashed=FALSE
        ORDER BY a.session_date DESC,a.scheduled_start DESC,a.id
        LIMIT @take OFFSET @skip;
        """;

    private const string TotalsQuery = """
        SELECT COUNT(*) FILTER (WHERE status='present'),
               COALESCE(SUM(duration_minutes) FILTER (WHERE status='present'),0),
               COALESCE(SUM(payable_amount) FILTER (WHERE status='present'),0)
        FROM teacher_attendance WHERE teacher_id=@teacher AND is_trashed=FALSE;
        """;

    public async Task<List<PersonNote>> NotesAsync(Guid teacher, CancellationToken ct)
    {
        await using var cmd = Command(NotesQuery, teacher);
        var notes = new List<PersonNote>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            notes.Add(new PersonNote(r.GetGuid(0), r.GetString(1), r.GetFieldValue<DateTimeOffset>(2), r.GetString(3)));
        return notes;
    }

    public async Task<List<TeacherCircleItem>> CirclesAsync(Guid teacher, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = Command(CirclesQuery, teacher);
        var circles = new List<TeacherCircleItem>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            circles.Add(new TeacherCircleItem(r.GetGuid(0), r.GetString(1), r.GetString(2),
                financeVisible ? r.GetDecimal(3) : null, r.GetBoolean(4), r.GetInt64(5)));
        return circles;
    }

    public async Task<List<TeacherSlotItem>> SlotsAsync(Guid teacher, CancellationToken ct)
    {
        await using var cmd = Command(SlotsQuery, teacher);
        var slots = new List<TeacherSlotItem>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            slots.Add(new TeacherSlotItem(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetInt16(3),
                r.GetFieldValue<TimeOnly>(4).ToString("HH:mm"), r.GetInt32(5), r.GetBoolean(6)));
        return slots;
    }

    public async Task<(List<TeacherAttendanceItem> Rows, long Total)> AttendanceAsync(
        Guid teacher, long take, PageRequest paging, bool paged, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = Command(AttendanceQuery, teacher);
        cmd.Parameters.AddWithValue("take", take);
        cmd.Parameters.AddWithValue("skip", paged ? paging.Offset : 0L);
        var rows = new List<TeacherAttendanceItem>();
        long total = 0;
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                total = r.ReadTotal();
                rows.Add(new TeacherAttendanceItem(
                    r.GetGuid(0), r.GetFieldValue<DateOnly>(1), r.GetString(2), r.GetFieldValue<TimeOnly>(3).ToString("HH:mm"),
                    r.GetInt32(4), r.GetString(5), financeVisible ? r.GetDecimal(6) : null, financeVisible ? r.GetDecimal(7) : null,
                    r.IsDBNull(8) ? null : r.GetString(8), r.GetFieldValue<DateTimeOffset>(9), r.GetInt64(10),
                    r.IsDBNull(11) ? null : r.GetGuid(11)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }

    public async Task<TeacherAttendanceTotals?> TotalsAsync(Guid teacher, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = Command(TotalsQuery, teacher);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new TeacherAttendanceTotals(r.GetInt64(0), r.GetInt64(1) / 60m, financeVisible ? r.GetDecimal(2) : null);
    }

    private NpgsqlCommand Command(string sql, Guid teacher)
    {
        var cmd = dataSource.CreateCommand(sql);
        cmd.Parameters.AddWithValue("teacher", teacher);
        return cmd;
    }
}
