using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// What may go to the trash and who may do it. Trash is a shared tool, but moving, restoring or purging a record still needs the
/// permission that owns the record, so a trash manager cannot hide financial history without finance.delete. Financial and
/// historical records may be put in the trash for correction but are never purged (a correction is a void or a reversal).
/// </summary>
public static class TrashRules
{
    public const string PayrollLockedMessage = "مسير رواتب شهر له حضور مرتبط بهذا السجل مقفل. افتح المسير من شاشة المواعيد أولًا ثم أعد المحاولة.";

    public static readonly IReadOnlySet<string> FinancialTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "payment", "monthly-charge", "teacher-attendance", "student-attendance",
        "enrollment", "collection-report", "advertising-expense", "operating-expense"
    };

    private static readonly IReadOnlyDictionary<string, string> DisplayNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["students"] = "الطلاب", ["student_notes"] = "ملاحظات الطلاب", ["teacher_notes"] = "ملاحظات المعلمات", ["circle_enrollments"] = "التحاقات الحلقات",
        ["monthly_charges"] = "الاستحقاقات", ["payments"] = "التحصيلات", ["teachers"] = "المعلمات", ["circles"] = "الحلقات",
        ["circle_schedule_slots"] = "مواعيد الحلقات", ["teacher_attendance"] = "حضور المعلمات", ["student_attendance"] = "حضور الطلاب", ["advertising_expenses"] = "الإعلانات",
        ["operating_expenses"] = "المصروفات التشغيلية", ["collection_reports"] = "تقارير التحصيل", ["school_settings"] = "إعدادات الدار",
        ["app_users"] = "الحسابات", ["user_permissions"] = "صلاحيات الحسابات", ["audit_log"] = "سجل التدقيق", ["trash_items"] = "سلة المهملات", ["system_backups"] = "سجل النسخ الاحتياطية"
    };

    public static string? RequiredPermission(string entityType) => entityType switch
    {
        "student" => "students.delete",
        "student-note" => "students.edit",
        "teacher" => "teachers.delete",
        "teacher-note" => "teachers.edit",
        "circle" => "circles.delete",
        "enrollment" => "circles.edit",
        "schedule-slot" => "schedule.edit",
        "teacher-attendance" or "student-attendance" => "attendance.edit",
        "monthly-charge" or "payment" or "collection-report" or "advertising-expense" or "operating-expense" => "finance.delete",
        _ => null
    };

    public static bool CanManage(ClaimsPrincipal principal, string entityType) =>
        RequiredPermission(entityType) is not { } permission || principal.HasClaim("permission", permission);

    public static bool CanReadFinance(ClaimsPrincipal principal) => principal.HasClaim("permission", "finance.read");

    public static bool CanEditFinancialValues(ClaimsPrincipal principal) => CanReadFinance(principal) && principal.HasClaim("permission", "finance.edit");

    /// <summary>The name shown to a reader who may not see money (no record name, only the kind).</summary>
    public static string SafeDisplayName(string entityType) => entityType switch
    {
        "student" => "طالب", "teacher" => "معلمة", "circle" => "حلقة", "student-note" => "ملاحظة طالب", "teacher-note" => "ملاحظة معلمة",
        "enrollment" => "التحاق", "monthly-charge" => "استحقاق شهري", "payment" => "حركة تحصيل", "schedule-slot" => "موعد حلقة",
        "teacher-attendance" => "حضور معلمة", "student-attendance" => "حضور طالب", "advertising-expense" => "مصروف إعلان",
        "operating-expense" => "مصروف تشغيلي", _ => "سجل"
    };

    /// <summary>The name kept with the trash row: the first readable field of the snapshot, or the table's Arabic name.</summary>
    public static string DisplayName(string snapshotJson, string table)
    {
        switch (table)
        {
            case "operating_expenses": return "مصروف تشغيلي";
            case "advertising_expenses": return "إعلان";
            case "payments": return "حركة تحصيل";
            case "monthly_charges": return "استحقاق شهري";
        }
        using var doc = JsonDocument.Parse(snapshotJson);
        foreach (var key in new[] { "full_name", "name", "description", "title", "student_code", "teacher_code", "circle_code", "note_text" })
            if (doc.RootElement.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString()))
                return value.GetString()!;
        return DisplayNames.GetValueOrDefault(table, table);
    }

    /// <summary>True when a snapshot holds a money field at any depth (restoring it needs finance.edit).</summary>
    public static bool HasFinancialFields(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return false;
        using var document = JsonDocument.Parse(json);
        return HasFinancialFields(document.RootElement);
    }

    private static bool HasFinancialFields(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Object => value.EnumerateObject().Any(p => AuditRedaction.IsFinancialField(p.Name) || HasFinancialFields(p.Value)),
        JsonValueKind.Array => value.EnumerateArray().Any(HasFinancialFields),
        _ => false
    };
}
