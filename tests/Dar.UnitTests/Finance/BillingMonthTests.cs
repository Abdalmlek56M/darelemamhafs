using Dar.Modules.Finance.Shared;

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
}
