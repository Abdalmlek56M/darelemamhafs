using Dar.Common.Domain;

namespace Dar.UnitTests.Finance;

public sealed class BillingMonthTests
{
    [Fact]
    public void Parses_year_dash_month_to_the_first_day()
    {
        Assert.True(BillingMonth.TryParse("2026-01", out var month));
        Assert.Equal(new DateOnly(2026, 1, 1), month);
        Assert.Equal("2026-01", BillingMonth.Format(month));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("not-a-month")]
    [InlineData("2026-13")]
    [InlineData("2026-1")]
    [InlineData("2026-01-15")]
    public void Rejects_anything_else(string? input)
    {
        Assert.False(BillingMonth.TryParse(input, out _));
    }

    [Theory]
    [InlineData(" 2026-01", true)]
    [InlineData("2026-01 ", true)]
    [InlineData("\t2026-02\n", true)]
    [InlineData(" 2026-13 ", false)]
    [InlineData("   ", false)]
    [InlineData(null, false)]
    public void Trimmed_parse_accepts_surrounding_spaces_only_when_the_month_is_valid(string? input, bool expected)
    {
        Assert.Equal(expected, BillingMonth.TryParseTrimmed(input, out _));
    }

    [Fact]
    public void Plain_parse_refuses_surrounding_spaces()
    {
        Assert.False(BillingMonth.TryParse(" 2026-01", out _));
        Assert.False(BillingMonth.TryParse("2026-01 ", out _));
    }
}
