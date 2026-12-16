using System.Globalization;
using Dar.Common.Domain;
using Dar.Modules.Academic.Contracts;

namespace Dar.Modules.Academic.Domain;

/// <summary>Validation of circle and schedule input, moved unchanged from the legacy endpoints (same Arabic messages).</summary>
public static class CircleRules
{
    public static string NormalizeCircleType(string? value) =>
        string.IsNullOrWhiteSpace(value) ? "group" : value.Trim().ToLowerInvariant();

    public static bool TryParseSlotTime(string? value, out TimeOnly time) =>
        TimeOnly.TryParseExact((value ?? string.Empty).Trim(), "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out time);

    /// <summary>Field errors of a circle form, or null when it is valid.</summary>
    public static Dictionary<string, string[]>? Validate(CircleWriteRequest r)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(r.Name) || r.Name.Trim().Length > 160) errors["name"] = ["اسم الحلقة مطلوب وبحد أقصى 160 حرفًا."];
        if (r.CircleCode?.Trim().Length > 40) errors["circleCode"] = ["كود الحلقة طويل جدًا."];
        if (r.MonthlyFee is < 0) errors["monthlyFee"] = ["الرسوم لا يمكن أن تكون سالبة."];
        if (r.ScheduleText?.Length > 300) errors["scheduleText"] = ["وصف المواعيد يجب ألا يتجاوز 300 حرف."];
        if (r.StartsOn == default) errors["startsOn"] = ["حدد تاريخ بدء الحلقة الفعلي."];
        if (!new[] { "individual", "group" }.Contains(NormalizeCircleType(r.CircleType), StringComparer.Ordinal))
            errors["circleType"] = ["اختر نوع الحلقة (فردية أو جماعية)."];
        if (MemberGender.IsInvalid(r.AudienceGender))
            errors["audienceGender"] = ["اختر فئة الحلقة بشكل صحيح (للنساء أو للرجال)."];
        return errors.Count == 0 ? null : errors;
    }

    /// <summary>Field errors of the weekly slots saved with a circle, or null.</summary>
    public static Dictionary<string, string[]>? ValidateDrafts(IReadOnlyList<ScheduleSlotDraft>? drafts, bool circleIsActive, Guid? teacherId)
    {
        if (drafts is null || drafts.Count == 0) return null;
        const string field = "slots";
        var errors = new Dictionary<string, string[]>();
        if (drafts.Count > 20) errors[field] = ["لا يمكن حفظ أكثر من 20 موعدًا أسبوعيًا للحلقة الواحدة."];
        if (!circleIsActive || teacherId is null || teacherId == Guid.Empty)
            errors[field] = ["لإضافة مواعيد فعلية، فعّل الحلقة وحدّد المعلمة المسؤولة أولًا."];
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var draft in drafts)
        {
            if (!IsValidSlot(draft.DayOfWeek, draft.DurationMinutes, draft.StartsAt, out var startsAt))
            {
                errors[field] = ["مواعيد الحلقة غير صحيحة: اختَر يومًا صحيحًا، ووقتًا بصيغة HH:mm، ومدة من 15 إلى 360 دقيقة."];
                continue;
            }
            if (!seen.Add(draft.DayOfWeek + "|" + startsAt.ToString("HH:mm")))
                errors[field] = ["توجد مواعيد مكررة داخل طلب الحفظ نفسه (نفس اليوم والوقت)."];
        }
        return errors.Count == 0 ? null : errors;
    }

    /// <summary>Day 0-6, 15 to 360 minutes, time as HH:mm.</summary>
    public static bool IsValidSlot(int dayOfWeek, int durationMinutes, string? startsAt, out TimeOnly time)
    {
        time = default;
        return dayOfWeek is >= 0 and <= 6 && durationMinutes is >= 15 and <= 360 && TryParseSlotTime(startsAt, out time);
    }
}
