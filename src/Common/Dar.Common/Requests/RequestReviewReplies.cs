using Microsoft.AspNetCore.Http;

namespace Dar.Common.Requests;

/// <summary>
/// What a review that did not finish answers: the status code and the Arabic message of every
/// <see cref="RequestReviewOutcome"/>. One table for the admin screen and the supervisor screen; only the text of the
/// payroll-lock refusal differs, so the caller passes it.
/// </summary>
public static class RequestReviewReplies
{
    public const string AdminLockedMessage = "مسير رواتب هذا الشهر مقفل. افتح المسير قبل اعتماد الطلب.";
    public const string SupervisorLockedMessage = "مسير رواتب هذا الشهر مقفل. افتح المسير قبل تعديل الحضور أو الأجر.";

    public static IResult Refusal(RequestReviewOutcome outcome, string lockedMessage) => outcome switch
    {
        RequestReviewOutcome.NotFound => Results.NotFound(new { message = "الطلب غير موجود." }),
        RequestReviewOutcome.Forbidden => Results.Json(new { message = "هذا الطلب خارج نطاقك." }, statusCode: StatusCodes.Status403Forbidden),
        RequestReviewOutcome.AlreadyReviewed => Results.Conflict(new { message = "تمت مراجعة هذا الطلب بالفعل." }),
        RequestReviewOutcome.MissingSchedule => Problem("request", "بيانات الموعد ناقصة."),
        RequestReviewOutcome.MissingAttendance => Problem("request", "سجل الحضور غير موجود."),
        RequestReviewOutcome.InvalidDuration => Problem("durationMinutes", "المدة المقترحة غير صحيحة."),
        RequestReviewOutcome.InvalidStatus => Problem("status", "حالة الحضور المقترحة غير صحيحة."),
        RequestReviewOutcome.InvalidAmount => Problem("amount", "تعذر حساب الأجر."),
        RequestReviewOutcome.Locked => Results.Conflict(new { message = lockedMessage }),
        RequestReviewOutcome.CompletedSessionExists => Results.Conflict(new { message = RequestEffectApplier.CompletedSessionMessage }),
        _ => Results.Problem()
    };

    private static IResult Problem(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}
