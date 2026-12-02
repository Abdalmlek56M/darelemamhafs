namespace Dar.Modules.Auditing.Persistence;

/// <summary>
/// One kind of record the data-reset screen can list. <see cref="Sql"/> selects (id, label) with no
/// ORDER BY; <see cref="OrderBy"/> is the order of the one-shot list. Candidates with no circle
/// (<see cref="CircleLinked"/> false) belong to the whole school, so a restricted account never sees them.
/// </summary>
public sealed record ResetCandidateSource(string Entity, string Sql, string OrderBy, bool CircleLinked, string ReadPermission);

/// <summary>The nine candidate kinds, each defined once for both the one-shot and the paged list.</summary>
public static class ResetCandidateCatalog
{
    public static readonly ResetCandidateSource TeacherAttendance = new("teacher-attendance", """
        SELECT a.id, concat(t.full_name,' · ',c.name,' · ',to_char(a.session_date,'DD/MM/YYYY'),' · ',a.status)
        FROM teacher_attendance a JOIN teachers t ON t.id=a.teacher_id JOIN circles c ON c.id=a.circle_id
        WHERE a.is_trashed=FALSE
        """, "ORDER BY a.session_date DESC,t.full_name,c.name;", true, "attendance.read");

    public static readonly ResetCandidateSource StudentAttendance = new("student-attendance", """
        SELECT sa.id, concat(s.full_name,' · ',c.name,' · ',to_char(sa.session_date,'DD/MM/YYYY'),' · ',sa.status)
        FROM student_attendance sa JOIN circle_enrollments ce ON ce.id=sa.enrollment_id
        JOIN students s ON s.id=ce.student_id JOIN circles c ON c.id=ce.circle_id
        WHERE sa.is_trashed=FALSE
        """, "ORDER BY sa.session_date DESC,s.full_name,c.name;", true, "attendance.read");

    public static readonly ResetCandidateSource ScheduleSlots = new("schedule-slots", """
        SELECT ss.id, concat(c.name,' · ',CASE ss.day_of_week WHEN 0 THEN 'الأحد' WHEN 1 THEN 'الاثنين' WHEN 2 THEN 'الثلاثاء' WHEN 3 THEN 'الأربعاء' WHEN 4 THEN 'الخميس' WHEN 5 THEN 'الجمعة' ELSE 'السبت' END,' · ',to_char(ss.starts_at,'HH24:MI'))
        FROM circle_schedule_slots ss JOIN circles c ON c.id=ss.circle_id
        WHERE ss.is_trashed=FALSE
        """, "ORDER BY c.name,ss.day_of_week,ss.starts_at;", true, "schedule.read");

    public static readonly ResetCandidateSource MonthlyCharges = new("monthly-charges", """
        SELECT mc.id, concat(s.full_name,' · ',c.name,' · ',mc.billing_month::text)
        FROM monthly_charges mc JOIN circle_enrollments ce ON ce.id=mc.enrollment_id
        JOIN students s ON s.id=ce.student_id JOIN circles c ON c.id=ce.circle_id
        WHERE mc.is_trashed=FALSE AND mc.voided_at IS NULL
        """, "ORDER BY mc.billing_month DESC,s.full_name;", true, "finance.read");

    public static readonly ResetCandidateSource Payments = new("payments", """
        SELECT p.id, concat(s.full_name,' · ',c.name,' · ',to_char(p.paid_at,'DD/MM/YYYY'))
        FROM payments p JOIN monthly_charges mc ON mc.id=p.monthly_charge_id
        JOIN circle_enrollments ce ON ce.id=mc.enrollment_id JOIN students s ON s.id=ce.student_id JOIN circles c ON c.id=ce.circle_id
        WHERE p.is_trashed=FALSE AND p.voided_at IS NULL
        """, "ORDER BY p.paid_at DESC,s.full_name;", true, "finance.read");

    public static readonly ResetCandidateSource AdvertisingExpenses = new("advertising-expenses", """
        SELECT a.id, concat(c.name,' · ',COALESCE(a.platform,'إعلان'),' · ',to_char(a.start_date,'DD/MM/YYYY'))
        FROM advertising_expenses a JOIN circles c ON c.id=a.circle_id
        WHERE a.is_trashed=FALSE
        """, "ORDER BY a.start_date DESC,c.name;", true, "finance.read");

    public static readonly ResetCandidateSource OperatingExpenses = new("operating-expenses", """
        SELECT o.id, concat(to_char(o.expense_date,'DD/MM/YYYY'),' · ',COALESCE(c.name,'مصروف عام للدار'),' · مصروف تشغيلي')
        FROM operating_expenses o LEFT JOIN circles c ON c.id=o.circle_id
        WHERE o.is_trashed=FALSE
        """, "ORDER BY o.expense_date DESC,o.description;", true, "finance.read");

    // The all-operational reset only adds unlinked school-wide expenses, because circle-linked expenses
    // are moved to Trash as children of each circle.
    public static readonly ResetCandidateSource GeneralOperatingExpenses = new("general-operating-expenses", """
        SELECT o.id, concat(to_char(o.expense_date,'DD/MM/YYYY'),' · مصروف عام للدار · مصروف تشغيلي')
        FROM operating_expenses o WHERE o.circle_id IS NULL AND o.is_trashed=FALSE
        """, "ORDER BY o.expense_date DESC,o.description;", false, "finance.read");

    public static readonly ResetCandidateSource CollectionReports = new("collection-reports", """
        SELECT id, concat(title,' · ',billing_month::text)
        FROM collection_reports WHERE is_trashed=FALSE
        """, "ORDER BY billing_month DESC,title;", false, "finance.read");

    private static readonly ResetCandidateSource[] All =
    [
        TeacherAttendance, StudentAttendance, ScheduleSlots, MonthlyCharges, Payments,
        AdvertisingExpenses, OperatingExpenses, GeneralOperatingExpenses, CollectionReports
    ];

    /// <summary>The source for the route key of GET /api/admin/reset-candidates/{entity}, or null when unknown.</summary>
    public static ResetCandidateSource? Find(string entity) => Array.Find(All, source => source.Entity == entity);
}
