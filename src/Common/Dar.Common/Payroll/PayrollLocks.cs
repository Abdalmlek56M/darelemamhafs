using Npgsql;

namespace Dar.Common.Payroll;

/// <summary>
/// The one question "is the payroll month of this date locked?". A month is locked from the first to the last
/// day by one row of payroll_locks keyed on the first day of the month, so the month of a date is cut in SQL
/// (date_trunc) and never by a time zone or a calendar library. Every writer of teacher attendance or pay asks here.
/// </summary>
public static class PayrollLocks
{
    private const string Sql = """
        SELECT is_locked FROM payroll_locks
        WHERE billing_month=date_trunc('month',@date::date)::date;
        """;

    private const string LockSql = """
        SELECT pg_advisory_xact_lock(hashtext('payroll_lock:' || to_char(date_trunc('month', @date::date), 'YYYY-MM')));
        """;

    /// <summary>Serializes a month's payroll lock check/change inside an active transaction to eliminate TOCTOU races.</summary>
    public static async Task AcquireMonthLockAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, DateOnly date, CancellationToken ct)
    {
        await using var lockCmd = new NpgsqlCommand(LockSql, connection, transaction);
        lockCmd.Parameters.AddWithValue("date", date);
        await lockCmd.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Checks on the caller's connection, inside its transaction when one is given, so the check and the write it guards run on one connection.</summary>
    public static async Task<bool> IsLockedAsync(NpgsqlConnection connection, NpgsqlTransaction? transaction, DateOnly date, CancellationToken ct)
    {
        if (transaction is not null)
            await AcquireMonthLockAsync(connection, transaction, date, ct);
        await using var command = new NpgsqlCommand(Sql, connection, transaction);
        command.Parameters.AddWithValue("date", date);
        return await command.ExecuteScalarAsync(ct) is true;
    }
}
