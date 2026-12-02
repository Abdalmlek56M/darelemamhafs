using Dar.Common.Domain;

namespace Dar.Modules.Finance.Contracts;

/// <summary>One enrollment's line of the monthly collection sheet (same JSON as the legacy API).</summary>
public sealed record CollectionRow(
    Guid EnrollmentId,
    Guid? ChargeId,
    Guid StudentId,
    string StudentCode,
    string StudentName,
    Guid CircleId,
    string CircleName,
    string TeacherName,
    decimal AgreedMonthlyFee,
    decimal AmountDue,
    decimal PaidAmount,
    string? Note,
    string PaymentStatus,
    DateOnly BillingMonth,
    DateOnly EnrollmentStartsOn,
    DateOnly? EnrollmentEndsOn,
    DateOnly CircleStartsOn)
{
    public decimal Balance => Money.NonNegativeBalance(AmountDue, PaidAmount);
}
