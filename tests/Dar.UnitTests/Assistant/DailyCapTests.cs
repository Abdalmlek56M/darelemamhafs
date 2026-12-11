using Dar.Common.Assistant;

namespace Dar.UnitTests.Assistant;

public class DailyCapTests
{
    private static readonly DateTimeOffset Noon = new(2026, 12, 11, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void One_address_is_stopped_at_the_limit_but_another_is_not()
    {
        var cap = new DailyCap(2);
        Assert.True(cap.Allow("a", Noon)); Assert.True(cap.Allow("a", Noon));
        Assert.False(cap.Allow("a", Noon));
        Assert.True(cap.Allow("b", Noon));
    }

    [Fact]
    public void The_allowance_resets_at_cairo_midnight()
    {
        var cap = new DailyCap(1);
        Assert.True(cap.Allow("a", Noon)); Assert.False(cap.Allow("a", Noon));
        Assert.True(cap.Allow("a", Noon.AddDays(1)));
    }
}
