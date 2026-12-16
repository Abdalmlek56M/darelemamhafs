using System.Globalization;
using System.Text.RegularExpressions;
using Dar.Common.Domain;

namespace Dar.Modules.Identity.Features.Profile;

public sealed record UserProfileInput(
    string? FirstName,
    string? MiddleName,
    string? LastName,
    string? Country,
    string? Nationality,
    string? DateOfBirth,
    string? Phone,
    bool IsWhatsappConfirmed,
    string? WhatsappPhone,
    string? TelegramHandle,
    string? NativeLanguage,
    string? MaritalStatus,
    string? Gender);

public sealed record ValidatedUserProfile(
    string FirstName,
    string MiddleName,
    string LastName,
    string DisplayName,
    string Country,
    string Nationality,
    DateOnly DateOfBirth,
    string Phone,
    bool IsWhatsappConfirmed,
    string WhatsappPhone,
    string? TelegramHandle,
    string NativeLanguage,
    string MaritalStatus,
    string Gender);

/// <summary>
/// Single source of truth for structured user profile validation (shared by 2-step registration and Google onboarding).
/// </summary>
public static class UserProfileValidator
{
    private static readonly Regex PhoneChars = new(@"[^\d+]", RegexOptions.Compiled);
    private static readonly Regex TelegramPattern = new(@"^(@?[A-Za-z][A-Za-z0-9_]{3,31}|\+?\d{7,18})$", RegexOptions.Compiled);

    public static readonly HashSet<string> AllowedMaritalStatuses = new(StringComparer.OrdinalIgnoreCase)
    {
        "single",
        "married",
        "divorced",
        "widowed",
        "prefer_not_to_say"
    };

    public static ValidatedUserProfile Validate(UserProfileInput input)
    {
        var first = CleanName(input.FirstName);
        var middle = CleanName(input.MiddleName);
        var last = CleanName(input.LastName);
        if (first.Length is < 2 or > 80)
            throw AppException.Validation("firstName", "اكتب الاسم الأول (من حرفين إلى 80 حرفًا).");
        if (middle.Length is < 2 or > 80)
            throw AppException.Validation("middleName", "اكتب الاسم الأوسط (من حرفين إلى 80 حرفًا).");
        if (last.Length is < 2 or > 80)
            throw AppException.Validation("lastName", "اكتب لقب العائلة (من حرفين إلى 80 حرفًا).");

        var country = (input.Country ?? "").Trim();
        if (country.Length is < 2 or > 80)
            throw AppException.Validation("country", "اختر أو اكتب بلد الإقامة.");

        var nationality = (input.Nationality ?? "").Trim();
        if (nationality.Length is < 2 or > 80)
            throw AppException.Validation("nationality", "اختر أو اكتب الجنسية.");

        var dobRaw = (input.DateOfBirth ?? "").Trim();
        if (!DateOnly.TryParseExact(dobRaw, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dob))
            throw AppException.Validation("dateOfBirth", "أدخل تاريخ ميلاد صحيح (YYYY-MM-DD).");

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (dob > today.AddYears(-4) || dob < today.AddYears(-110))
            throw AppException.Validation("dateOfBirth", "تاريخ الميلاد غير منطقي. تأكد من سنة الميلاد.");

        var phone = NormalizePhone(input.Phone);
        if (!IsValidPhone(phone))
            throw AppException.Validation("phone", "أدخل رقم موبايل صحيح مع كود الدولة (مثال: +201012345678).");

        string whatsappPhone;
        if (input.IsWhatsappConfirmed)
        {
            whatsappPhone = phone;
        }
        else
        {
            var altWhatsapp = NormalizePhone(input.WhatsappPhone);
            if (!IsValidPhone(altWhatsapp))
                throw AppException.Validation("whatsappPhone", "أكّد أن رقم الموبايل عليه واتساب، أو أدخل رقم واتساب صحيح للتواصل.");
            whatsappPhone = altWhatsapp;
        }

        string? telegram = null;
        var rawTelegram = (input.TelegramHandle ?? "").Trim();
        if (rawTelegram.Length > 0)
        {
            if (rawTelegram.Length > 80 || !TelegramPattern.IsMatch(rawTelegram))
                throw AppException.Validation("telegramHandle", "حساب تليجرام يجب أن يكون يوزرنيم (مثل @username) أو رقم هاتف صحيح.");
            telegram = rawTelegram.StartsWith('@') || char.IsDigit(rawTelegram[0]) || rawTelegram.StartsWith('+')
                ? rawTelegram
                : "@" + rawTelegram;
        }

        var nativeLanguage = (input.NativeLanguage ?? "").Trim();
        if (nativeLanguage.Length is < 2 or > 60)
            throw AppException.Validation("nativeLanguage", "اختر أو اكتب اللغة الأم.");

        var maritalStatus = (input.MaritalStatus ?? "").Trim().ToLowerInvariant();
        if (!AllowedMaritalStatuses.Contains(maritalStatus))
            throw AppException.Validation("maritalStatus", "اختر الحالة الاجتماعية.");

        if (!MemberGender.TryNormalize(input.Gender, out var gender) || string.IsNullOrEmpty(gender))
            throw AppException.Validation("gender", "اختر النوع (ذكر أو أنثى).");

        var displayName = BuildDisplayName(first, middle, last);

        return new ValidatedUserProfile(
            first,
            middle,
            last,
            displayName,
            country,
            nationality,
            dob,
            phone,
            input.IsWhatsappConfirmed,
            whatsappPhone,
            telegram,
            nativeLanguage,
            maritalStatus,
            gender);
    }

    public static string BuildDisplayName(string first, string middle, string last)
    {
        var combined = string.Join(' ', new[] { first, middle, last }.Where(s => !string.IsNullOrWhiteSpace(s)));
        return combined.Length > 160 ? combined[..160] : combined;
    }

    private static string CleanName(string? value) =>
        string.Join(' ', (value ?? "").Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries));

    public static string NormalizePhone(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return "";
        var arabicNormalized = raw.Trim()
            .Replace('٠', '0').Replace('١', '1').Replace('٢', '2').Replace('٣', '3').Replace('٤', '4')
            .Replace('٥', '5').Replace('٦', '6').Replace('٧', '7').Replace('٨', '8').Replace('٩', '9');
        var cleaned = PhoneChars.Replace(arabicNormalized, "");
        if (cleaned.StartsWith("00", StringComparison.Ordinal))
            cleaned = "+" + cleaned[2..];
        // Keep only leading '+' if present.
        if (cleaned.Length > 1 && cleaned.IndexOf('+', 1) >= 0)
            cleaned = cleaned[0] + cleaned[1..].Replace("+", "");
        return cleaned;
    }

    public static bool IsValidPhone(string normalized)
    {
        if (string.IsNullOrWhiteSpace(normalized)) return false;
        var digits = normalized.StartsWith('+') ? normalized[1..] : normalized;
        return digits.Length is >= 7 and <= 18 && digits.All(char.IsDigit);
    }
}
