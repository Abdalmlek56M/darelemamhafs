namespace Dar.Modules.Finance.Contracts;

/// <summary>An enrollment that still has no charge for the month. Identity and ids only, no money.</summary>
public sealed record EnrollmentOption(
    Guid EnrollmentId, Guid StudentId, string StudentCode, string StudentName,
    Guid CircleId, string CircleName, string TeacherName);

/// <summary>A live charge of the month, shown so a payment can pick it. Ids and names only.</summary>
public sealed record ChargeOption(
    Guid MonthlyChargeId, string StudentCode, string StudentName, string CircleName, DateOnly BillingMonth);

public sealed record FinanceEntryOptionsResponse(
    DateOnly BillingMonth, IReadOnlyList<EnrollmentOption> Enrollments, IReadOnlyList<ChargeOption> Charges,
    long EnrollmentsTotal, long ChargesTotal);
