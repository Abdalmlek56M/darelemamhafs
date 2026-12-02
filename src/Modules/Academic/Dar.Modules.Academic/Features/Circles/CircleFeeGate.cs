using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Permissions;

namespace Dar.Modules.Academic.Features.Circles;

/// <summary>
/// Who may send a monthly fee with a circle. An account without finance.edit must not send one (403);
/// one with it must send a valid amount. Same rules and Arabic messages as the legacy endpoints.
/// </summary>
internal static class CircleFeeGate
{
    private const string TooLarge = "رسوم الحلقة تتجاوز الحد المسموح أو لا يمكن تمثيلها بدقة منزلتين عشريتين.";

    /// <summary>Creating: the fee to store (0 when the account cannot edit money) or the refusal.</summary>
    public static (IResult? Refusal, decimal Fee) ForCreate(ClaimsPrincipal principal, decimal? requested)
    {
        var canEdit = FinanceAccess.CanEdit(principal);
        if (!canEdit && requested is not null) return (Results.Forbid(), 0m);
        if (!canEdit) return (null, 0m);
        if (requested is null) return (Problem("الرسوم الشهرية مطلوبة عند إنشاء الحلقة مع صلاحية التعديل المالي."), 0m);
        return Money.TryNormalizeNonNegativeCurrency(requested.Value, out var fee) ? (null, fee) : (Problem(TooLarge), 0m);
    }

    /// <summary>Updating: the new fee (null keeps the stored one when the account cannot edit money) or the refusal.</summary>
    public static (IResult? Refusal, decimal? Fee) ForUpdate(ClaimsPrincipal principal, decimal? requested)
    {
        var canEdit = FinanceAccess.CanEdit(principal);
        if (!canEdit && requested is not null) return (Results.Forbid(), null);
        if (!canEdit) return (null, null);
        if (requested is null) return (Problem("الرسوم الشهرية مطلوبة عند تعديل البيانات المالية."), null);
        return Money.TryNormalizeNonNegativeCurrency(requested.Value, out var fee) ? (null, fee) : (Problem(TooLarge), null);
    }

    private static IResult Problem(string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { ["monthlyFee"] = [message] });
}
