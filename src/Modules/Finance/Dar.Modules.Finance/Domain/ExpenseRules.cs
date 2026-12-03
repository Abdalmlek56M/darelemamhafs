using Dar.Common.Domain;
using Dar.Modules.Finance.Contracts;

namespace Dar.Modules.Finance.Domain;

/// <summary>
/// What makes an expense well formed, in the legacy order and with the legacy Arabic messages. Pure rules: no database. Both
/// expense kinds round money to two decimals and refuse what the database column could not hold.
/// </summary>
public static class ExpenseRules
{
    public const int MaxCategoryLength = 100, MaxDescriptionLength = 240, MaxNoteLength = 5000, MaxPlatformLength = 120, MaxAdvertisingDays = 3650;
    private const string BadAmount = "اكتب مبلغًا أكبر من صفر لا يتجاوز الحد المسموح، بدقة منزلتين عشريتين.";
    private const string BadAdvertising = "حدد الحلقة والتاريخ والمدة والتكلفة اليومية بشكل صحيح. المدة من يوم إلى 3650 يومًا.";
    private const string BadDailyCost = "التكلفة اليومية تتجاوز الحد المسموح لمدة الإعلان أو لا يمكن تمثيلها بدقة منزلتين عشريتين.";

    /// <summary>The amount rounded to two decimals (it must be above zero and within the 14-digit column), or the refusal.</summary>
    public static IResult? NormalizeOperatingAmount(decimal amount, out decimal normalized) =>
        Money.TryNormalizePositiveCurrency(amount, out normalized, Money.MaximumNumeric14Currency)
            ? null
            : Problem("amount", BadAmount);

    /// <summary>The field errors of an operating expense, or null when it is well formed.</summary>
    public static IResult? CheckOperating(OperatingExpenseWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.ExpenseDate == default) errors["expenseDate"] = ["حدد تاريخ المصروف."];
        if (string.IsNullOrWhiteSpace(request.Category) || request.Category.Trim().Length > MaxCategoryLength) errors["category"] = ["التصنيف مطلوب وبحد أقصى 100 حرف."];
        if (string.IsNullOrWhiteSpace(request.Description) || request.Description.Trim().Length > MaxDescriptionLength) errors["description"] = ["وصف المصروف مطلوب وبحد أقصى 240 حرفًا."];
        if (request.Amount <= 0) errors["amount"] = ["اكتب مبلغًا أكبر من صفر."];
        if (request.Note?.Length > MaxNoteLength) errors["note"] = ["الملاحظات طويلة جدًا."];
        return errors.Count == 0 ? null : Results.ValidationProblem(errors);
    }

    /// <summary>
    /// The refusal of an advertising run that is not well formed, or null and the daily cost rounded to two decimals. The daily cost
    /// may not make the total (cost times days) overflow the 14-digit total column.
    /// </summary>
    public static IResult? CheckAdvertising(AdvertisingExpenseWriteRequest request, out decimal dailyCost)
    {
        dailyCost = 0;
        if (request.CircleId == Guid.Empty || request.StartDate == default || request.DaysCount is < 1 or > MaxAdvertisingDays
            || request.Platform?.Length > MaxPlatformLength || request.Note?.Length > MaxNoteLength)
            return Problem("advertising", BadAdvertising);
        return Money.TryNormalizeNonNegativeCurrency(request.DailyCost, out dailyCost, MaxDailyCost(request.DaysCount))
            ? null
            : Problem("dailyCost", BadDailyCost);
    }

    /// <summary>The highest daily cost whose total over the given days still fits the 14-digit column (and the 12-digit daily column).</summary>
    public static decimal MaxDailyCost(int days) =>
        Math.Min(Money.MaximumNumeric12Currency, decimal.Floor(Money.MaximumNumeric14Currency * 100m / days) / 100m);

    private static IResult Problem(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}
