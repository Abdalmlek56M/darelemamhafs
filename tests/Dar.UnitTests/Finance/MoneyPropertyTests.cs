using Dar.Common.Domain;
using Dar.Modules.Finance.Domain;

namespace Dar.UnitTests.Finance;

/// <summary>
/// Property checks on the money rules the finance writes depend on, over seeded random amounts (the seed is fixed, so a failure repeats):
/// rounding is idempotent and stays within a cent, the payment ceiling agrees with whole-cent arithmetic, and the advertising limit
/// never lets cost times days leave the column.
/// </summary>
public sealed class MoneyPropertyTests
{
    private const int Samples = 20_000;

    private static IEnumerable<decimal> RandomAmounts(int seed)
    {
        var random = new Random(seed);
        for (var i = 0; i < Samples; i++)
        {
            var scale = (int)Math.Pow(10, random.Next(0, 7));
            yield return Math.Round((decimal)random.NextDouble() * scale, random.Next(0, 6));
        }
    }

    [Fact]
    public void Rounding_is_idempotent_stays_within_half_a_cent_and_never_gains_decimals()
    {
        foreach (var amount in RandomAmounts(1))
        {
            var once = Money.RoundCurrency(amount);
            Assert.Equal(once, Money.RoundCurrency(once));
            Assert.True(Math.Abs(once - amount) <= 0.005m, $"{amount} -> {once}");
            Assert.Equal(once, decimal.Round(once, 2));
        }
    }

    [Fact]
    public void A_positive_payment_is_accepted_exactly_when_it_rounds_to_at_least_one_cent()
    {
        foreach (var amount in RandomAmounts(2))
        {
            var accepted = Money.TryNormalizePaymentAmount(amount, out var normalized);
            Assert.Equal(amount > 0m && Money.RoundCurrency(amount) > 0m, accepted);
            if (accepted) Assert.InRange(normalized, 0.01m, Money.MaximumPaymentAmount);
        }
    }

    [Fact]
    public void The_payment_ceiling_agrees_with_whole_cent_arithmetic()
    {
        var random = new Random(3);
        for (var i = 0; i < Samples; i++)
        {
            var dueCents = random.NextInt64(0, 5_000_000);
            var paidCents = random.NextInt64(0, dueCents + 1);
            var payCents = random.NextInt64(1, 5_000_000);
            var exceeds = Money.ExceedsOutstanding(payCents / 100m, dueCents / 100m, paidCents / 100m);
            Assert.Equal(payCents > dueCents - paidCents, exceeds);
        }
    }

    [Fact]
    public void Paying_the_exact_balance_in_any_split_never_exceeds_and_one_cent_more_always_does()
    {
        var random = new Random(4);
        for (var i = 0; i < 2_000; i++)
        {
            var due = random.NextInt64(1, 2_000_000);
            var paid = 0L;
            while (paid < due)
            {
                var part = Math.Min(random.NextInt64(1, due + 1), due - paid);
                Assert.False(Money.ExceedsOutstanding(part / 100m, due / 100m, paid / 100m));
                paid += part;
            }
            Assert.True(Money.ExceedsOutstanding(0.01m, due / 100m, paid / 100m));
        }
    }

    [Fact]
    public void The_advertising_limit_keeps_cost_times_days_inside_the_column_for_every_run_length()
    {
        for (var days = 1; days <= ExpenseRules.MaxAdvertisingDays; days++)
        {
            var max = ExpenseRules.MaxDailyCost(days);
            Assert.True(max * days <= Money.MaximumNumeric14Currency, $"{days} days");
            Assert.True(max >= 0m && max <= Money.MaximumNumeric12Currency);
        }
    }
}
