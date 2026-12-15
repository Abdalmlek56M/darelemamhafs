namespace Dar.Common.Domain;

public sealed record SystemRoleDefinition(
    string Code,
    string NameAr,
    string DescriptionAr,
    string[] DefaultPermissions);

/// <summary>
/// Canonical fixed roles for Dar El-Emam Hafs. Selecting a role assigns its standard permission bundle
/// so administrators never have to hand-pick 67 checkboxes unless they explicitly customize overrides.
/// </summary>
public static class SystemRoles
{
    public const string Admin = "admin";
    public const string Supervisor = "supervisor";
    public const string Teacher = "teacher";
    public const string Student = "student";
    public const string Guardian = "guardian";

    private static readonly string[] AdminPermissions = PermissionCodes.All
        .Select(p => p.Code)
        .Where(c => c is not ("student.portal" or "guardian.portal"))
        .ToArray();

    private static readonly string[] SupervisorPermissions =
    [
        "supervisor.portal",
        "supervisor.live",
        "supervisor.absences",
        "supervisor.unpaid",
        "supervisor.attendance.correct",
        "supervisor.teachers.read",
        "supervisor.students.read",
        "supervisor.students.create",
        "supervisor.students.edit",
        "supervisor.students.notes",
        "supervisor.circles.read",
        "supervisor.circles.edit",
        "circles.invites.manage",
        "circles.requests.approve",
        "supervisor.teachers.notes",
        "supervisor.attendance.requests",
        "supervisor.communication",
        "supervisor.reports",
        "meet.view",
        "meet.media.view",
        "account.password.self"
    ];

    private static readonly string[] TeacherPermissions =
    [
        "teacher.portal",
        "teacher.attendance",
        "teacher.earnings.self",
        "teacher.students.read",
        "teacher.subscriptions.read",
        "teacher.notes.write",
        "teacher.calendar",
        "teacher.history.self",
        "teacher.requests",
        "meet.view",
        "account.password.self"
    ];

    private static readonly string[] StudentPermissions =
    [
        "student.portal",
        "account.password.self"
    ];

    private static readonly string[] GuardianPermissions =
    [
        "guardian.portal",
        "account.password.self"
    ];

    public static readonly SystemRoleDefinition[] All =
    [
        new(Admin, "مدير الدار", "صلاحيات كاملة لإدارة الدار والحسابات والمالية والإعدادات.", AdminPermissions),
        new(Supervisor, "مشرف / مشرفة", "متابعة الحلقات والغياب والمتأخرات والمعلمين وطلبات الحضور ضمن نطاق الإشراف.", SupervisorPermissions),
        new(Teacher, "معلم / معلمة", "إدارة الحلقات وتسجيل حضور الطلاب ومتابعة المستحقات وتقديم الطلبات.", TeacherPermissions),
        new(Student, "طالب / طالبة", "الدخول إلى بوابة الطالب لمتابعة الحلقات والمواعيد والحضور والاشتراكات.", StudentPermissions),
        new(Guardian, "ولي أمر", "الدخول إلى بوابة ولي الأمر لمتابعة الأبناء المربوطين من الإدارة فقط.", GuardianPermissions)
    ];

    public static SystemRoleDefinition? Find(string? code) =>
        string.IsNullOrWhiteSpace(code)
            ? null
            : All.FirstOrDefault(r => string.Equals(r.Code, code.Trim(), StringComparison.OrdinalIgnoreCase));

    public static string InferFromPermissions(IEnumerable<string> permissions)
    {
        var set = new HashSet<string>(permissions, StringComparer.Ordinal);
        if (set.Contains("users.manage") || set.Contains("settings.manage") || set.Contains("dashboard.read")) return Admin;
        if (set.Contains("supervisor.portal")) return Supervisor;
        if (set.Contains("teacher.portal")) return Teacher;
        if (set.Contains("guardian.portal")) return Guardian;
        return Student;
    }

    public static bool HasManagementAccess(IEnumerable<string> permissions) =>
        permissions.Any(p => p is "dashboard.read" or "users.manage" or "settings.manage"
            or "students.read" or "teachers.read" or "circles.read" or "finance.read"
            or "audit.read" or "trash.manage" or "backup.manage" or "exports.manage");
}
