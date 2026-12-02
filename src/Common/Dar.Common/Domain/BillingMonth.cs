using System.Globalization;
using Microsoft.AspNetCore.Http;

namespace Dar.Common.Domain;

/// <summary>The "YYYY-MM" month that finance, attendance and payroll routes take, parsed the way the legacy API parses it.</summary>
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

    /// <summary>Like <see cref="TryParse"/> but ignores spaces around the text (the payroll lock routes do).</summary>
    public static bool TryParseTrimmed(string? input, out DateOnly month) => TryParse(input?.Trim(), out month);

    public static string Format(DateOnly month) => month.ToString("yyyy-MM", CultureInfo.InvariantCulture);

    /// <summary>The 400 answer for a missing or malformed month, under the given field name.</summary>
    public static IResult Invalid(string field = "month") =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [FormatMessage] });
}
