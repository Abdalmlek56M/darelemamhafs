namespace Dar.Modules.Identity.Features.Settings;

/// <summary>The checks of PUT /api/admin/settings, in the legacy order, with the legacy Arabic messages. Each returns the field errors or null.</summary>
public static class SettingsRules
{
    private static readonly (string Field, int Max)[] TextLimits =
    [
        ("whatsappTemplateAbsence", 1000), ("whatsappTemplateUnpaid", 1000), ("whatsappTemplateTeacherFollowup", 1000),
        ("whatsappTemplateStudentFollowup", 1000), ("teacherNotesBanner", 600)
    ];

    private static Dictionary<string, string[]> Error(string field, string message) => new() { [field] = [message] };

    public static Dictionary<string, string[]>? Check(AdminSettingsWriteRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.BrandName) || request.BrandName.Trim().Length > 200) return Error("brandName", "اكتب اسم الدار في حدود 200 حرف.");
        if (request.TrashRetentionDays is < 1 or > 3650) return Error("trashRetentionDays", "مدة الاحتفاظ يجب أن تكون من يوم إلى 3650 يومًا.");
        foreach (var (field, url) in new[] { ("facebookUrl", request.FacebookUrl), ("tiktokUrl", request.TiktokUrl), ("whatsappUrl", request.WhatsappUrl) })
            if (!IsSafeHttpsUrl(url)) return Error(field, "استخدم رابطًا كاملًا يبدأ بـ https:// أو اترك الحقل فارغًا.");
        var texts = new[] { request.WhatsappTemplateAbsence, request.WhatsappTemplateUnpaid, request.WhatsappTemplateTeacherFollowup, request.WhatsappTemplateStudentFollowup, request.TeacherNotesBanner };
        for (var i = 0; i < TextLimits.Length; i++)
            if (texts[i] is { } value && value.Length > TextLimits[i].Max) return Error(TextLimits[i].Field, $"النص يجب ألا يتجاوز {TextLimits[i].Max} حرفًا.");
        return null;
    }

    public static bool IsSafeHttpsUrl(string? value) =>
        string.IsNullOrWhiteSpace(value) || (Uri.TryCreate(value.Trim(), UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && uri.Host.Length > 0);
}
