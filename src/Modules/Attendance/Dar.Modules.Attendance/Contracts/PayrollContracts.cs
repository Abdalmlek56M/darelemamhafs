namespace Dar.Modules.Attendance.Contracts;

/// <summary>Body of POST /api/admin/payroll/lock and /unlock: the month ("YYYY-MM") and the reason.</summary>
public sealed record PayrollLockRequest(string? Month, string? Note);

/// <summary>The lock state of one payroll month; a month that was never locked answers isLocked false and nulls.</summary>
public sealed record PayrollLockState(
    string Month, bool IsLocked, DateTimeOffset? LockedAt, string? Note, DateTimeOffset? UnlockedAt, string? UnlockNote);
