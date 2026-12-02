using Dar.Common.Domain;
using Dar.Common.Validation;
using Dar.Modules.Secretariat.Contracts;

namespace Dar.Modules.Secretariat.Domain;

/// <summary>Validation of student input, moved unchanged from the legacy endpoints (same Arabic messages).</summary>
public static class StudentRules
{
    public static readonly string[] Statuses = ["active", "paused", "withdrawn", "archived"];

    /// <summary>Field errors of the student form, or null when it is valid.</summary>
    public static Dictionary<string, string[]>? Validate(StudentWriteRequest r)
    {
        var e = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(r.FullName) || r.FullName.Trim().Length > 180) e["fullName"] = ["اسم الطالب مطلوب وبحد أقصى 180 حرفًا."];
        if (r.StudentCode?.Trim().Length > 40) e["studentCode"] = ["كود الطالب يجب ألا يتجاوز 40 حرفًا."];
        if (r.AgeYears is < 0 or > 120) e["ageYears"] = ["العمر يجب أن يكون بين صفر و120 سنة."];
        if (RecordRules.HasInvalidPhoneChars(r.Phone)) e["phone"] = [PhoneMessage("رقم الهاتف")];
        if (RecordRules.HasInvalidPhoneChars(r.GuardianPhone)) e["guardianPhone"] = [PhoneMessage("هاتف ولي الأمر")];
        if (r.GuardianName?.Trim().Length > 180) e["guardianName"] = ["اسم ولي الأمر طويل جدًا."];
        if (r.Notes?.Length > 10000) e["notes"] = ["الملاحظات طويلة جدًا."];
        if (!Statuses.Contains(r.Status, StringComparer.Ordinal)) e["status"] = ["اختر حالة صحيحة للطالب."];
        if (r.JoinedOn == default) e["joinedOn"] = ["تاريخ الالتحاق غير صحيح."];
        if (MemberGender.IsInvalid(r.Gender)) e["gender"] = ["اختر جنسًا صحيحًا."];
        if (MemberGender.IsInvalid(r.GuardianGender)) e["guardianGender"] = ["اختر جنس ولي الأمر بشكل صحيح."];
        return e.Count == 0 ? null : e;
    }

    /// <summary>The error of a note text that is empty or too long, or null.</summary>
    public static Dictionary<string, string[]>? ValidateNote(string? text) =>
        string.IsNullOrWhiteSpace(text) || text.Trim().Length > 10000
            ? new Dictionary<string, string[]> { ["noteText"] = ["اكتب ملاحظة من 1 إلى 10000 حرف."] }
            : null;

    private static string PhoneMessage(string subject) =>
        subject + " يجب أن يحتوي أرقامًا فقط مع الرموز + - ( ) والمسافات، بحد أقصى 40 حرفًا.";
}
