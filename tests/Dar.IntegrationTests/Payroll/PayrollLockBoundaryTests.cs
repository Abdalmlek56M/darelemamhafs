using Dar.Common.Payroll;
using Npgsql;

namespace Dar.IntegrationTests.Payroll;

/// <summary>
/// Property check on the month boundary of the payroll lock: for EVERY day of four years (one leap year, so 29 Feb,
/// every 1st and every last day of a month included) a date is locked exactly when its own month has a row with
/// is_locked = TRUE. Which months are locked, unlocked or missing is drawn from a fixed seed, so a failure repeats.
/// Uses years 2090-2093 so it never meets the rows of other tests; requires DAR_TEST_DATABASE (a disposable database).
/// </summary>
public sealed class PayrollLockBoundaryTests
{
    private const int FirstYear = 2090;
    private const int Years = 4;

    [Fact]
    public async Task Every_day_of_four_years_is_locked_exactly_when_its_month_is()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var dataSource = NpgsqlDataSource.Create(IntegrationDatabase.Require()!);
        var states = await SeedRandomStatesAsync(dataSource);
        try
        {
            await using var connection = await dataSource.OpenConnectionAsync();
            var checkedDays = 0;
            for (var day = new DateOnly(FirstYear, 1, 1); day.Year < FirstYear + Years; day = day.AddDays(1))
            {
                var expected = states.TryGetValue(new DateOnly(day.Year, day.Month, 1), out var locked) && locked;
                Assert.True(expected == await PayrollLocks.IsLockedAsync(connection, null, day, CancellationToken.None), $"day {day:yyyy-MM-dd} expected locked={expected}");
                checkedDays++;
            }
            Assert.Equal(1461, checkedDays);
        }
        finally { await CleanAsync(dataSource); }
    }

    [Fact]
    public async Task The_check_inside_a_transaction_agrees_with_the_check_outside_one_on_month_edges()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var dataSource = NpgsqlDataSource.Create(IntegrationDatabase.Require()!);
        var states = await SeedRandomStatesAsync(dataSource);
        try
        {
            await using var connection = await dataSource.OpenConnectionAsync();
            await using var other = await dataSource.OpenConnectionAsync();
            await using var transaction = await connection.BeginTransactionAsync();
            foreach (var month in states.Keys)
                foreach (var edge in new[] { month, month.AddDays(-1), month.AddMonths(1).AddDays(-1), month.AddMonths(1) })
                {
                    var inside = await PayrollLocks.IsLockedAsync(connection, transaction, edge, CancellationToken.None);
                    var outside = await PayrollLocks.IsLockedAsync(other, null, edge, CancellationToken.None);
                    Assert.True(inside == outside, $"edge {edge:yyyy-MM-dd}: transaction {inside}, outside {outside}");
                }
        }
        finally { await CleanAsync(dataSource); }
    }

    private static async Task<Dictionary<DateOnly, bool>> SeedRandomStatesAsync(NpgsqlDataSource dataSource)
    {
        await CleanAsync(dataSource);
        var random = new Random(20261203);
        var states = new Dictionary<DateOnly, bool>();
        for (var month = new DateOnly(FirstYear, 1, 1); month.Year < FirstYear + Years; month = month.AddMonths(1))
        {
            var draw = random.Next(3); // 0 = no row, 1 = locked, 2 = unlocked again
            if (draw == 0) continue;
            states[month] = draw == 1;
            await using var insert = dataSource.CreateCommand("INSERT INTO payroll_locks(billing_month,is_locked) VALUES(@month,@locked);");
            insert.Parameters.AddWithValue("month", month);
            insert.Parameters.AddWithValue("locked", draw == 1);
            await insert.ExecuteNonQueryAsync();
        }
        return states;
    }

    private static async Task CleanAsync(NpgsqlDataSource dataSource)
    {
        await using var delete = dataSource.CreateCommand("DELETE FROM payroll_locks WHERE billing_month>=@from AND billing_month<@to;");
        delete.Parameters.AddWithValue("from", new DateOnly(FirstYear, 1, 1));
        delete.Parameters.AddWithValue("to", new DateOnly(FirstYear + Years, 1, 1));
        await delete.ExecuteNonQueryAsync();
    }
}
