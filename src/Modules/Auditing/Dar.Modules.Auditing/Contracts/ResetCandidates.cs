namespace Dar.Modules.Auditing.Contracts;

/// <summary>A record offered in the data-reset screen: its id and a one-line Arabic label.</summary>
public sealed record ResetCandidate(Guid Id, string Label);

/// <summary>Every candidate list the reset screen shows at once (GET /api/admin/reset-candidates).</summary>
public sealed record ResetCandidateLists(
    IReadOnlyList<ResetCandidate> TeacherAttendance, IReadOnlyList<ResetCandidate> StudentAttendance,
    IReadOnlyList<ResetCandidate> ScheduleSlots, IReadOnlyList<ResetCandidate> MonthlyCharges,
    IReadOnlyList<ResetCandidate> Payments, IReadOnlyList<ResetCandidate> AdvertisingExpenses,
    IReadOnlyList<ResetCandidate> OperatingExpenses, IReadOnlyList<ResetCandidate> GeneralOperatingExpenses,
    IReadOnlyList<ResetCandidate> CollectionReports);
