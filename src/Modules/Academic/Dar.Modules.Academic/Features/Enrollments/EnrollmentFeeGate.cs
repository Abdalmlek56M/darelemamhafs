using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;

namespace Dar.Modules.Academic.Features.Enrollments;

/// <summary>
/// Who may send an agreed monthly fee with an enrollment. An account without finance.edit must not send one (403) and
/// the circle fee applies; one with it must send a valid amount (create) or may omit it (bulk). Same rules and Arabic
/// messages as the legacy endpoints.
/// </summary>
public static class EnrollmentFeeGate
{
    /// <summary>One enrollment: the fee to store (null = the circle fee) or the refusal.</summary>
    public static (IResult? Refusal, decimal? Fee) ForCreate(ClaimsPrincipal principal, decimal? requested)
    {
        if (!FinanceAccess.CanEdit(principal)) return (requested is null ? null : Results.Forbid(), null);
        if (requested is null) return (EnrollmentReplies.Problem("agreedMonthlyFee", "الرسوم المتفق عليها مطلوبة عند التعديل المالي."), null);
        return Money.TryNormalizeNonNegativeCurrency(requested.Value, out var fee)
            ? (null, fee)
            : (EnrollmentReplies.Problem("agreedMonthlyFee", "الرسوم المتفق عليها تتجاوز الحد المسموح أو لا يمكن تمثيلها بدقة منزلتين عشريتين."), null);
    }

    /// <summary>Bulk: one fee per requested student (null = the circle fee) or the first refusal.</summary>
    public static (IResult? Refusal, decimal?[] Fees) ForBulk(ClaimsPrincipal principal, IReadOnlyList<BulkEnrollmentStudent> requested)
    {
        var fees = new decimal?[requested.Count];
        for (var index = 0; index < requested.Count; index++)
        {
            if (requested[index].AgreedMonthlyFee is not { } fee) continue;
            if (!FinanceAccess.CanEdit(principal)) return (Results.Forbid(), fees);
            if (!Money.TryNormalizeNonNegativeCurrency(fee, out var normalized))
                return (EnrollmentReplies.Problem("agreedMonthlyFee", "رسوم أحد الطلاب غير صالحة (رقم غير سالب بمنزلتين عشريتين على الأكثر)."), fees);
            fees[index] = normalized;
        }
        return (null, fees);
    }
}
