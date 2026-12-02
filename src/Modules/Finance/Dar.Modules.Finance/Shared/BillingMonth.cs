using System.Globalization;

namespace Dar.Modules.Finance.Shared;

/// <summary>The "YYYY-MM" month every finance read takes, parsed the way the legacy API parses it.</summary>
public static class BillingMonth
{
    public const string FormatMessage = "حدد الشهر بصيغة YYYY-MM.";

    public static bool TryParse(string? input, out DateOnly month)
    {
        month = default;
        if (string.IsNullOrWhiteSpace(input)
            || !DateOnly.TryParseExact(input + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
            return false;
        month = parsed;
        return true;
    }

    public static string Format(DateOnly month) => month.ToString("yyyy-MM", CultureInfo.InvariantCulture);

    /// <summary>The 400 answer for a missing or malformed month, under the given field name.</summary>
    public static IResult Invalid(string field = "month") =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [FormatMessage] });
}
