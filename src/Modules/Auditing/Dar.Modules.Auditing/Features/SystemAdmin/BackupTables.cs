namespace Dar.Modules.Auditing.Features.SystemAdmin;

/// <summary>The fixed allow-lists of tables for scoped backups and for the data export (never taken from the request).</summary>
public static class BackupTables
{
    private static readonly IReadOnlyDictionary<string, string[]> ByScope = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
    {
        ["students"] = ["students", "student_notes", "circle_enrollments", "monthly_charges", "payments", "student_attendance"],
        ["teachers"] = ["teachers", "teacher_notes", "teacher_attendance"],
        ["circles"] = ["circles", "circle_schedule_slots", "circle_enrollments", "monthly_charges", "payments", "teacher_attendance", "student_attendance", "advertising_expenses", "operating_expenses"],
        ["finance"] = ["monthly_charges", "payments", "advertising_expenses", "operating_expenses", "collection_reports"],
        ["schedule"] = ["circle_schedule_slots", "teacher_attendance", "student_attendance"],
        ["admin"] = ["app_users", "permissions", "user_permissions", "audit_log", "school_settings", "trash_items", "system_backups"]
    };

    public static bool Knows(string scope) => ByScope.ContainsKey(scope);

    public static string[] ForScopes(IEnumerable<string> scopes) => scopes.SelectMany(s => ByScope[s]).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();

    public static string[] TablesForEntityExport(string entityType) => entityType switch
    {
        "student" => ["students", "student_notes", "circle_enrollments", "monthly_charges", "payments", "student_attendance", "circles", "teachers", "circle_schedule_slots"],
        "teacher" => ["teachers", "teacher_notes", "circles", "circle_schedule_slots", "circle_enrollments", "students", "teacher_attendance", "student_attendance"],
        "circle" => ["circles", "circle_schedule_slots", "circle_enrollments", "students", "teachers", "student_notes", "student_attendance", "teacher_attendance", "monthly_charges", "payments", "advertising_expenses", "operating_expenses"],
        _ => throw new ArgumentException("نوع التصدير التفصيلي غير مدعوم.")
    };

    public static string[] ForExport(IEnumerable<string> requestedScopes)
    {
        var scopes = requestedScopes.Select(x => x.Trim().ToLowerInvariant()).Where(x => x.Length > 0).Distinct().ToArray();
        if (scopes.Length == 0 || scopes.Contains("all", StringComparer.OrdinalIgnoreCase))
            return ByScope.Values.SelectMany(x => x).Append("students").Append("teachers").Append("circles").Append("operating_expenses")
                .Append("advertising_expenses").Append("teacher_attendance").Append("collection_reports").Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        if (scopes.Any(x => !ByScope.ContainsKey(x))) throw new ArgumentException("اختر قسمًا صحيحًا للتصدير.");
        return ForScopes(scopes);
    }
}
