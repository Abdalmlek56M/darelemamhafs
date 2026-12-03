namespace Dar.Modules.Finance.Contracts;

/// <summary>Body of POST /api/payments. The date is ignored on purpose: the server clock decides when it was paid.</summary>
public sealed record PaymentWriteRequest(Guid MonthlyChargeId, decimal Amount, DateTimeOffset? PaidAt, string? Method, string? Reference, string? Note);

/// <summary>The payment a POST /api/payments created. The amount needs finance.read.</summary>
public sealed record CreatedPayment(Guid Id, Guid MonthlyChargeId, decimal? Amount, DateTimeOffset PaidAt, string? Method, string? Reference, string? Note);

/// <summary>The payment an earlier request with the same Idempotency-Key created (answered 200, not 201).</summary>
public sealed record ReplayedPayment(
    Guid Id, Guid MonthlyChargeId, decimal? Amount, DateTimeOffset PaidAt, string? Method, string? Reference, string? Note, bool Replayed = true);

/// <summary>The payment after it was voided (nothing is deleted: the row stays, marked void).</summary>
public sealed record VoidedPayment(Guid Id, Guid MonthlyChargeId, DateTimeOffset? VoidedAt, string? VoidReason);
