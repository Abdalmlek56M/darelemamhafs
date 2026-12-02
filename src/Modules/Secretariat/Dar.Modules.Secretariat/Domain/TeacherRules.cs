using Dar.Common.Domain;
using Dar.Common.Validation;
using Dar.Modules.Secretariat.Contracts;

namespace Dar.Modules.Secretariat.Domain;

/// <summary>Validation of teacher input and the permissions of a new teacher account, moved unchanged from the legacy endpoints.</summary>
public static class TeacherRules
{
    /// <summary>Permissions given to a new teacher account; the creator must hold all of them.</summary>
    public static readonly string[] AccountPermissions =
    [
        "teacher.portal", "teacher.attendance", "teacher.earnings.self",
        "teacher.students.read", "teacher.subscriptions.read", "teacher.notes.write",
        "teacher.calendar", "teacher.history.self", "teacher.requests", "account.password.self"
    ];

    private static readonly string[] Statuses = ["active", "inactive", "archived"];

    public static Dictionary<string, string[]>? Validate(TeacherWriteRequest r)
    {
        var e = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(r.FullName) || r.FullName.Trim().Length > 180) e["fullName"] = ["اسم المعلمة مطلوب وبحد أقصى 180 حرفًا."];
        if (r.TeacherCode?.Trim().Length > 40) e["teacherCode"] = ["كود المعلمة طويل جدًا."];
        if (r.HourlyRate is < 0) e["hourlyRate"] = ["أجر الساعة لا يمكن أن يكون سالبًا."];
        if (RecordRules.HasInvalidPhoneChars(r.Phone)) e["phone"] = ["رقم الهاتف يجب أن يحتوي أرقامًا فقط مع الرموز + - ( ) والمسافات، بحد أقصى 40 حرفًا."];
        if (!Statuses.Contains(r.Status, StringComparer.Ordinal)) e["status"] = ["حالة المعلمة غير صحيحة."];
        if (MemberGender.IsInvalid(r.Gender)) e["gender"] = ["اختر جنسًا صحيحًا."];
        return e.Count == 0 ? null : e;
    }
}
