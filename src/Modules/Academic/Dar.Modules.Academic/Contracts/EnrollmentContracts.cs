namespace Dar.Modules.Academic.Contracts;

/// <summary>Body of POST /api/enrollments. Same JSON names and defaults as the legacy API.</summary>
public sealed record EnrollmentWriteRequest(Guid StudentId, Guid CircleId, DateOnly StartsOn, decimal? AgreedMonthlyFee, bool AllowClosedCircle = false);

/// <summary>One student of a bulk enrollment with an optional explicit fee.</summary>
public sealed record BulkEnrollmentStudent(Guid StudentId, decimal? AgreedMonthlyFee);

/// <summary>
/// Body of POST /api/circle-enrollments/bulk: the legacy studentIds list (the circle fee applies) or a per-student list
/// with an explicit agreed fee. The explicit list wins when both are present.
/// </summary>
public sealed record BulkEnrollmentWriteRequest(
    Guid CircleId, DateOnly StartsOn, List<Guid>? StudentIds, bool AllowClosedCircle = false, List<BulkEnrollmentStudent>? Students = null);

/// <summary>Body of PATCH /api/enrollments/{id}/pause and /resume.</summary>
public sealed record EnrollmentStatusChangeRequest(DateOnly? EffectiveOn, string? Reason);

/// <summary>Body of PATCH /api/enrollments/{id}/end.</summary>
public sealed record EnrollmentEndRequest(DateOnly? EndsOn);

/// <summary>Answer of POST /api/enrollments (201). The fee is null for an account that cannot read finance.</summary>
public sealed record CreatedEnrollment(Guid Id, Guid StudentId, Guid CircleId, DateOnly StartsOn, decimal? AgreedMonthlyFee, string Status);

/// <summary>Answer of POST /api/circle-enrollments/bulk.</summary>
public sealed record BulkEnrollmentResult(int Added, int Skipped, int FeesApplied);

/// <summary>Answer of pause and resume.</summary>
public sealed record EnrollmentStatusChange(Guid Id, string Status, DateOnly EffectiveOn);

/// <summary>Answer of end. The fee is null for an account that cannot read finance.</summary>
public sealed record EndedEnrollment(Guid Id, Guid StudentId, Guid CircleId, DateOnly StartsOn, DateOnly EndsOn, decimal? AgreedMonthlyFee, string Status);
