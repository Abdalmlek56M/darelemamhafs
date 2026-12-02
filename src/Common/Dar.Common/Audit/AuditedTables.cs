namespace Dar.Common.Audit;

/// <summary>
/// The fixed allow-lists behind the audit trail, moved unchanged from the legacy system service so
/// both hosts read one copy. Table and column names only ever come from these lists, never from input.
/// </summary>
public static class AuditedTables
{
    /// <summary>Trash entity type (as the screens name it) to the physical table.</summary>
    public static readonly IReadOnlyDictionary<string, string> Trash = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["student"] = "students", ["teacher"] = "teachers", ["circle"] = "circles",
        ["student-note"] = "student_notes", ["teacher-note"] = "teacher_notes", ["student-attendance"] = "student_attendance", ["enrollment"] = "circle_enrollments",
        ["monthly-charge"] = "monthly_charges", ["payment"] = "payments",
        ["collection-report"] = "collection_reports", ["schedule-slot"] = "circle_schedule_slots",
        ["teacher-attendance"] = "teacher_attendance", ["advertising-expense"] = "advertising_expenses",
        ["operating-expense"] = "operating_expenses"
    };

    /// <summary>
    /// Audit restore is limited to descriptive profile fields. Money, attendance, enrollment lifecycle,
    /// schedule assignments and trash flags are excluded: correcting those needs a reversal or void,
    /// never a history rewrite. A table missing here also loses its "restore previous values" button.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string[]> RestoreColumns = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
    {
        ["students"] = ["student_code", "full_name", "age_years", "phone", "guardian_name", "guardian_phone", "joined_on", "status", "notes"],
        ["teachers"] = ["teacher_code", "full_name", "phone", "status", "notes"],
        ["circles"] = ["circle_code", "name", "schedule_text"],
        ["student_notes"] = ["note_text"],
        ["teacher_notes"] = ["note_text"]
    };

    /// <summary>
    /// Explicit endpoints historically label an entity with a singular or hyphenated name while the generic
    /// middleware knows the table. Only these aliases match, so a nearby event for another entity cannot
    /// inherit this request's snapshots.
    /// </summary>
    public static string[] EntityTypes(string table) => table switch
    {
        "students" => ["student", "students"],
        "student_notes" => ["student-note", "student_note", "student_notes"],
        "teachers" => ["teacher", "teachers"],
        "circles" => ["circle", "circles"],
        "circle_enrollments" => ["enrollment", "circle-enrollment", "circle_enrollment", "circle_enrollments"],
        "circle_schedule_slots" => ["circle_schedule_slot", "schedule-slot", "schedule_slot", "circle_schedule_slots"],
        "teacher_attendance" => ["teacher-attendance", "teacher_attendance"],
        "advertising_expenses" => ["advertising_expense", "advertising-expense", "advertising_expenses"],
        "operating_expenses" => ["operating_expense", "operating-expense", "operating_expenses"],
        "monthly_charges" => ["monthly_charge", "monthly-charge", "charge", "monthly_charges"],
        "payments" => ["payment", "payments"],
        "collection_reports" => ["collection_report", "collection-report", "collection_reports"],
        "app_users" => ["app_user", "app-user", "user", "app_users"],
        _ => [table]
    };

    /// <summary>True when a snapshot may be read for the table (restorable, trashable, or the user table).</summary>
    public static bool CanSnapshot(string table) =>
        RestoreColumns.ContainsKey(table)
        || Trash.Values.Contains(table, StringComparer.OrdinalIgnoreCase)
        || table == "app_users";
}
