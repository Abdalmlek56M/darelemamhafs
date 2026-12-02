namespace Dar.Common.Validation;

/// <summary>Small rules every record form shares (students, teachers, circles).</summary>
public static class RecordRules
{
    /// <summary>Digits, + - ( ) and spaces only, at most 40 characters.</summary>
    public static bool HasInvalidPhoneChars(string? value)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        return trimmed.Length > 40 || trimmed.Any(ch => !(char.IsAsciiDigit(ch) || ch is '+' or ' ' or '-' or '(' or ')'));
    }

    /// <summary>A generated code such as CIR-20261202101530123-42 for a record saved without one.</summary>
    public static string NewCode(string prefix) => $"{prefix}-{DateTime.UtcNow:yyyyMMddHHmmssfff}-{Random.Shared.Next(10, 99)}";
}
