using Dar.Common.Payroll;
using Npgsql;

namespace DarEltahfeez.Api;

/// <summary>Legacy entry point of the payroll month check; the query lives in Dar.Common and is shared with the new host.</summary>
public static class PayrollLockService
{
    public static Task<bool> IsLockedAsync(NpgsqlDataSource db, DateOnly sessionDate, CancellationToken ct) =>
        PayrollLocks.IsLockedAsync(db, sessionDate, ct);
}
