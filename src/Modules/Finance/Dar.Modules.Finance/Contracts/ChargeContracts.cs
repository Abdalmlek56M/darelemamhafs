namespace Dar.Modules.Finance.Contracts;

/// <summary>Body of POST /api/charges: one enrollment's fee for one month (billingMonth is YYYY-MM).</summary>
public sealed record ChargeWriteRequest(Guid EnrollmentId, string BillingMonth, decimal AmountDue, string? Note);

/// <summary>Body of PUT /api/charges/{id}: the new amount and note of an open charge.</summary>
public sealed record ChargeUpdateRequest(decimal AmountDue, string? Note);

/// <summary>Body of the two void routes. The reason is required (3 to 500 characters); the note is not used.</summary>
public sealed record VoidRequest(string? Reason, string? Note = null);

/// <summary>The charge a POST /api/charges created. The amount needs finance.read.</summary>
public sealed record CreatedCharge(Guid Id, Guid EnrollmentId, DateOnly BillingMonth, decimal? AmountDue, string? Note);

/// <summary>The charge an earlier request with the same Idempotency-Key created (answered 200, not 201).</summary>
public sealed record ReplayedCharge(Guid Id, Guid EnrollmentId, DateOnly BillingMonth, decimal? AmountDue, string? Note, bool Replayed = true);

/// <summary>The charge after PUT /api/charges/{id}. The amount needs finance.read.</summary>
public sealed record UpdatedCharge(Guid Id, decimal? AmountDue, string? Note);

/// <summary>The charge after it was voided (nothing is deleted: the row stays, marked void).</summary>
public sealed record VoidedCharge(Guid Id, DateTimeOffset? VoidedAt, string? VoidReason);
