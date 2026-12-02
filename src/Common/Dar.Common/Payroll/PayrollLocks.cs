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

    /// <summary>Checks on the caller's connection, inside its transaction when one is given (so the answer belongs to the same snapshot as the write).</summary>
    public static async Task<bool> IsLockedAsync(NpgsqlConnection connection, NpgsqlTransaction? transaction, DateOnly date, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(Sql, connection, transaction);
        command.Parameters.AddWithValue("date", date);
        return await command.ExecuteScalarAsync(ct) is true;
    }

    /// <summary>Checks on a pooled connection, outside any transaction (the legacy host's mark-attendance route still does).</summary>
    public static async Task<bool> IsLockedAsync(NpgsqlDataSource dataSource, DateOnly date, CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand(Sql);
        command.Parameters.AddWithValue("date", date);
        return await command.ExecuteScalarAsync(ct) is true;
    }
}
