using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Secretariat.Contracts;
using Npgsql;

namespace Dar.Modules.Secretariat.Persistence;

/// <summary>The sections of a student's history. The SQL is the legacy statements, unchanged.</summary>
public sealed class StudentHistoryRepository(NpgsqlDataSource dataSource)
{
    private const string EnrollmentsQuery = """
        SELECT ce.id,ce.circle_id,c.name,COALESCE(t.full_name,''),ce.starts_on,ce.ends_on,ce.agreed_monthly_fee,ce.status
        FROM circle_enrollments ce JOIN circles c ON c.id=ce.circle_id LEFT JOIN teachers t ON t.id=c.teacher_id
        WHERE ce.student_id=@id AND ce.is_trashed=FALSE AND {{CIRCLE:ce.circle_id}} ORDER BY ce.starts_on DESC;
        """;

    private const string ChargesQuery = """
        SELECT mc.id,mc.billing_month,mc.amount_due,mc.note,c.name,p.id,p.amount,p.paid_at,p.method,p.reference,p.note,(p.receipt_file_path IS NOT NULL OR p.receipt_data IS NOT NULL),mc.voided_at,mc.void_reason,p.voided_at,p.void_reason,
               CASE
                 WHEN ce.is_trashed OR s.is_trashed THEN 'التحاق الطالب أو ملفه محذوف.'
                 WHEN ce.status <> 'active' THEN 'اشتراك الطالب غير نشط.'
                 WHEN s.status <> 'active' THEN 'ملف الطالب غير نشط.'
                 WHEN (now() AT TIME ZONE 'Africa/Cairo')::date < ce.starts_on THEN 'لم تبدأ فترة اشتراك الطالب بعد.'
                 WHEN ce.ends_on IS NOT NULL AND (now() AT TIME ZONE 'Africa/Cairo')::date > ce.ends_on THEN 'انتهت فترة اشتراك الطالب.'
                 ELSE NULL
               END AS void_blocked_reason
        FROM circle_enrollments ce JOIN circles c ON c.id=ce.circle_id
        JOIN students s ON s.id=ce.student_id
        JOIN monthly_charges mc ON mc.enrollment_id=ce.id
        LEFT JOIN payments p ON p.monthly_charge_id=mc.id AND p.is_trashed=FALSE WHERE ce.student_id=@id AND ce.is_trashed=FALSE AND mc.is_trashed=FALSE AND {{CIRCLE:ce.circle_id}}
        ORDER BY mc.billing_month DESC,p.paid_at DESC;
        """;

    private const string NotesQuery = "SELECT n.id,n.note_text,n.created_at,COALESCE(u.display_name,''),COUNT(*) OVER() AS total FROM student_notes n LEFT JOIN app_users u ON u.id=n.created_by WHERE n.student_id=@id AND n.is_trashed=FALSE ORDER BY n.created_at DESC,n.id DESC";

    private const string AttendanceQuery = """
        WITH ranked_attendance AS (
            SELECT sa.id,sa.session_date,c.name AS circle_name,ss.starts_at,sa.status,COALESCE(t.full_name,'') AS teacher_name,sa.note,sa.marked_at,
                   ROW_NUMBER() OVER(PARTITION BY ce.student_id,sa.schedule_slot_id,sa.session_date ORDER BY sa.marked_at DESC,sa.id DESC) AS student_session_row
            FROM student_attendance sa
            JOIN circle_enrollments ce ON ce.id=sa.enrollment_id
            JOIN circles c ON c.id=ce.circle_id
            JOIN circle_schedule_slots ss ON ss.id=sa.schedule_slot_id
            LEFT JOIN teachers t ON t.id=c.teacher_id
            WHERE ce.student_id=@id AND sa.is_trashed=FALSE AND ce.is_trashed=FALSE AND c.is_trashed=FALSE AND {{CIRCLE:ce.circle_id}}
        )
        SELECT id,session_date,circle_name,starts_at,status,teacher_name,note,marked_at,COUNT(*) OVER() AS total
        FROM ranked_attendance WHERE student_session_row=1
        ORDER BY session_date DESC,starts_at DESC,marked_at DESC,id
        """;

    public async Task<List<StudentEnrollment>> EnrollmentsAsync(Guid id, AccessScope scope, bool financeVisible, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand(ScopeSql.Apply(EnrollmentsQuery));
        ScopeSql.Bind(cmd, scope);
        cmd.Parameters.AddWithValue("id", id);
        var rows = new List<StudentEnrollment>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            rows.Add(new StudentEnrollment(r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetString(3),
                r.GetFieldValue<DateOnly>(4), r.IsDBNull(5) ? null : r.GetFieldValue<DateOnly>(5),
                financeVisible ? r.GetDecimal(6) : null, r.GetString(7)));
        return rows;
    }

    /// <summary>Charges with their payments, newest month first (one row per payment, grouped here).</summary>
    public async Task<List<ChargeHistoryItem>> ChargesAsync(Guid id, AccessScope scope, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand(ScopeSql.Apply(ChargesQuery));
        ScopeSql.Bind(cmd, scope);
        cmd.Parameters.AddWithValue("id", id);
        var charges = new Dictionary<Guid, ChargeAccumulator>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            var chargeId = r.GetGuid(0);
            if (!charges.TryGetValue(chargeId, out var charge))
            {
                charge = new ChargeAccumulator(chargeId, r.GetFieldValue<DateOnly>(1), r.GetDecimal(2),
                    r.IsDBNull(3) ? null : r.GetString(3), r.GetString(4),
                    r.IsDBNull(12) ? null : r.GetFieldValue<DateTimeOffset>(12), r.IsDBNull(13) ? null : r.GetString(13));
                charges.Add(chargeId, charge);
            }
            if (!r.IsDBNull(5)) charge.Payments.Add(ReadPayment(r));
        }
        return charges.Values.Select(c => c.ToItem()).ToList();
    }

    public async Task<(List<PersonNote> Notes, long Total)> NotesAsync(Guid id, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand(paged ? NotesQuery + " LIMIT @take OFFSET @skip" : NotesQuery + " LIMIT 500");
        cmd.Parameters.AddWithValue("id", id);
        if (paged) BindPage(cmd, paging);
        var notes = new List<PersonNote>();
        long total = 0;
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                total = r.ReadTotal();
                notes.Add(new PersonNote(r.GetGuid(0), r.GetString(1), r.GetFieldValue<DateTimeOffset>(2), r.GetString(3)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (notes, total);
    }

    public async Task<(List<StudentAttendanceItem> Rows, long Total)> AttendanceAsync(Guid id, AccessScope scope, PageRequest paging, bool paged, CancellationToken ct)
    {
        var sql = ScopeSql.Apply(paged ? AttendanceQuery + " LIMIT @take OFFSET @skip" : AttendanceQuery + " LIMIT 500");
        await using var cmd = dataSource.CreateCommand(sql);
        ScopeSql.Bind(cmd, scope);
        cmd.Parameters.AddWithValue("id", id);
        if (paged) BindPage(cmd, paging);
        var rows = new List<StudentAttendanceItem>();
        long total = 0;
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                total = r.ReadTotal();
                rows.Add(new StudentAttendanceItem(r.GetGuid(0), r.GetFieldValue<DateOnly>(1), r.GetString(2),
                    r.GetFieldValue<TimeOnly>(3).ToString("HH:mm"), r.GetString(4), r.GetString(5),
                    r.IsDBNull(6) ? null : r.GetString(6), r.GetFieldValue<DateTimeOffset>(7)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (rows, total);
    }

    private static void BindPage(NpgsqlCommand cmd, PageRequest paging)
    {
        cmd.Parameters.AddWithValue("take", paging.PageSize);
        cmd.Parameters.AddWithValue("skip", paging.Offset);
    }

    private static PaymentHistoryItem ReadPayment(NpgsqlDataReader r) => new(
        r.GetGuid(5), r.GetDecimal(6), r.GetFieldValue<DateTimeOffset>(7), r.IsDBNull(8) ? null : r.GetString(8),
        r.IsDBNull(9) ? null : r.GetString(9), r.IsDBNull(10) ? null : r.GetString(10), r.GetBoolean(11),
        r.IsDBNull(14) ? null : r.GetFieldValue<DateTimeOffset>(14), r.IsDBNull(15) ? null : r.GetString(15),
        r.IsDBNull(16) ? null : r.GetString(16));

    /// <summary>A charge while its payment rows are still being read.</summary>
    private sealed class ChargeAccumulator(
        Guid id, DateOnly month, decimal amountDue, string? note, string circleName, DateTimeOffset? voidedAt, string? voidReason)
    {
        public List<PaymentHistoryItem> Payments { get; } = [];

        // Voided payments stay listed but no longer count as paid.
        public ChargeHistoryItem ToItem()
        {
            var paid = Payments.Where(p => p.VoidedAt is null).Sum(p => p.Amount);
            return new ChargeHistoryItem(id, month, amountDue, paid, Money.NonNegativeBalance(amountDue, paid), note, circleName, voidedAt, voidReason, Payments);
        }
    }
}
