using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Domain;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Dar.UnitTests.Finance;

public sealed class ExpenseRulesTests
{
    private static readonly Guid Circle = Guid.Parse("b0000000-0000-4000-8000-00000000000a");
    private static readonly DateOnly Day = new(2026, 1, 5);

    private static OperatingExpenseWriteRequest Operating(string category = "إيجار", string description = "إيجار المقر", decimal amount = 100m, string? note = null, DateOnly? date = null) =>
        new(date ?? Day, category, description, amount, null, note);

    private static AdvertisingExpenseWriteRequest Advertising(int days = 5, decimal daily = 10m, Guid? circle = null, string? platform = "فيسبوك", string? note = null, DateOnly? start = null) =>
        new(circle ?? Circle, platform, start ?? Day, days, daily, note);

    private static string[] ErrorKeys(IResult result) =>
        [.. ((HttpValidationProblemDetails)Assert.IsType<ProblemHttpResult>(result).ProblemDetails).Errors.Keys.Order()];

    [Fact]
    public void A_well_formed_operating_expense_passes() => Assert.Null(ExpenseRules.CheckOperating(Operating()));

    [Fact]
    public void Every_bad_operating_field_is_reported_under_its_own_name()
    {
        var bad = Operating(category: " ", description: new string('د', 241), amount: 0m, note: new string('n', 5001), date: default(DateOnly));
        Assert.Equal(["amount", "category", "description", "expenseDate", "note"], ErrorKeys(ExpenseRules.CheckOperating(bad)!));
    }

    [Theory]
    [InlineData(100, 100)]
    [InlineData(10.005, 10.01)]
    [InlineData(10.004, 10.00)]
    [InlineData(0.01, 0.01)]
    public void The_operating_amount_is_rounded_to_two_decimals_away_from_zero(double input, double expected)
    {
        Assert.Null(ExpenseRules.NormalizeOperatingAmount((decimal)input, out var normalized));
        Assert.Equal((decimal)expected, normalized);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    [InlineData(0.004)]
    public void Zero_negative_and_sub_cent_operating_amounts_are_refused(double input)
    {
        var refused = ExpenseRules.NormalizeOperatingAmount((decimal)input, out _);
        Assert.Equal(["amount"], ErrorKeys(refused!));
    }

    [Fact]
    public void The_operating_amount_may_use_the_whole_14_digit_column_and_not_one_cent_more()
    {
        Assert.Null(ExpenseRules.NormalizeOperatingAmount(999_999_999_999.99m, out _));
        Assert.NotNull(ExpenseRules.NormalizeOperatingAmount(1_000_000_000_000.00m, out _));
    }

    [Fact]
    public void A_well_formed_advertising_run_passes_and_rounds_the_daily_cost()
    {
        Assert.Null(ExpenseRules.CheckAdvertising(Advertising(daily: 10.555m), out var daily));
        Assert.Equal(10.56m, daily);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(3651)]
    [InlineData(-1)]
    public void The_run_length_is_one_to_3650_days(int days) =>
        Assert.Equal(["advertising"], ErrorKeys(ExpenseRules.CheckAdvertising(Advertising(days: days), out _)!));

    [Fact]
    public void A_missing_circle_a_missing_date_or_too_long_text_is_the_general_advertising_error()
    {
        Assert.Equal(["advertising"], ErrorKeys(ExpenseRules.CheckAdvertising(Advertising(circle: Guid.Empty), out _)!));
        Assert.Equal(["advertising"], ErrorKeys(ExpenseRules.CheckAdvertising(Advertising(start: default(DateOnly)), out _)!));
        Assert.Equal(["advertising"], ErrorKeys(ExpenseRules.CheckAdvertising(Advertising(platform: new string('p', 121)), out _)!));
        Assert.Equal(["advertising"], ErrorKeys(ExpenseRules.CheckAdvertising(Advertising(note: new string('n', 5001)), out _)!));
    }

    [Fact]
    public void A_free_run_is_allowed_but_a_negative_daily_cost_is_not()
    {
        Assert.Null(ExpenseRules.CheckAdvertising(Advertising(daily: 0m), out _));
        Assert.Equal(["dailyCost"], ErrorKeys(ExpenseRules.CheckAdvertising(Advertising(daily: -0.01m), out _)!));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(7)]
    [InlineData(30)]
    [InlineData(365)]
    [InlineData(3650)]
    public void The_highest_daily_cost_keeps_the_total_inside_the_column_and_one_cent_more_does_not(int days)
    {
        var max = ExpenseRules.MaxDailyCost(days);
        Assert.True(max * days <= Dar.Common.Domain.Money.MaximumNumeric14Currency);
        Assert.True((max + 0.01m) * days > Dar.Common.Domain.Money.MaximumNumeric14Currency
                    || max == Dar.Common.Domain.Money.MaximumNumeric12Currency);
        Assert.Null(ExpenseRules.CheckAdvertising(Advertising(days: days, daily: max), out _));
        Assert.NotNull(ExpenseRules.CheckAdvertising(Advertising(days: days, daily: max + 0.01m), out _));
    }
}
