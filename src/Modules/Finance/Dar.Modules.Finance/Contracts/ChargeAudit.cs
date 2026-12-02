namespace Dar.Modules.Finance.Contracts;

/// <summary>One monthly charge whose amount differs from the agreed fee of its enrollment.</summary>
public sealed record ChargeAuditRow(
    Guid ChargeId, Guid EnrollmentId, string StudentName, string StudentCode, string CircleName,
    decimal AmountDue, decimal AgreedFee, decimal Paid, decimal Difference, decimal BalanceAfterCorrection);

public sealed record ChargeAuditReport(string Month, int Count, IReadOnlyList<ChargeAuditRow> Rows, long Total);
