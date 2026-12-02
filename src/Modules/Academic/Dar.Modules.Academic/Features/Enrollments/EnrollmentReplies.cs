namespace Dar.Modules.Academic.Features.Enrollments;

/// <summary>The refusals every enrollment write shares, with the legacy status codes and shapes.</summary>
internal static class EnrollmentReplies
{
    public static IResult Problem(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    public static IResult Conflict(string message) => Results.Conflict(new { message });

    public static IResult Raced() => Conflict("تغيرت حالة الالتحاق أثناء العملية. حدّث البيانات ثم أعد المحاولة.");

    /// <summary>True when the date lies after today (server calendar, like the legacy API).</summary>
    public static bool IsFuture(DateOnly date) => date > Today();

    public static DateOnly Today() => DateOnly.FromDateTime(DateTime.Today);
}
