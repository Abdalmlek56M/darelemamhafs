using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Features.ProfitSummary;

namespace Dar.UnitTests.Finance;

public sealed class ProfitSummaryBuilderTests
{
    private static readonly Guid CircleA = Guid.Parse("00000000-0000-0000-0000-00000000000a");
    private static readonly Guid CircleB = Guid.Parse("00000000-0000-0000-0000-00000000000b");
    private static readonly Guid Teacher = Guid.Parse("00000000-0000-0000-0000-0000000000a1");

    private static CollectionRow Row(Guid circle, string name, Guid? charge, decimal due, decimal paid) => new(
        Guid.NewGuid(), charge, Guid.NewGuid(), "S", "Student", circle, name, "T", 100m, due, paid, null,
        "unpaid", new DateOnly(2026, 1, 1), new DateOnly(2026, 1, 1), null, new DateOnly(2026, 1, 1));

    [Fact]
    public void Net_is_billed_minus_advertising_teacher_pay_and_other_expenses()
    {
        var response = new ProfitSummaryBuilder()
            .AddCollections([Row(CircleA, "A", Guid.NewGuid(), 300m, 100m), Row(CircleB, "B", null, 0m, 0m)])
            .AddAdvertising([(CircleA, "A", 20m)])
            .AddOperatingExpenses([(CircleA, "A", 10m), (null, null, 5m)])
            .AddTeacherPayByCircle([(CircleA, 60m)])
            .Build("2026-01", [new TeacherPayRow(Teacher, "T", 2, 120m, 60m)], unmarkedPastSessions: 3);

        Assert.Equal("2026-01", response.Month);
        Assert.Equal(300m, response.Dashboard.Billed);
        Assert.Equal(100m, response.Dashboard.Collected);
        Assert.Equal(200m, response.Dashboard.Balance);
        Assert.Equal(20m, response.Dashboard.Advertising);
        Assert.Equal(60m, response.Dashboard.TeacherPay);
        Assert.Equal(15m, response.Dashboard.OtherExpenses);
        Assert.Equal(205m, response.Dashboard.Net);
        Assert.Equal(1, response.Dashboard.WithoutChargeCount);
        Assert.Equal(3, response.Dashboard.UnmarkedPastSessions);
    }

    [Fact]
    public void Circles_are_ordered_by_net_then_name_and_linked_expenses_skip_unlinked_ones()
    {
        var response = new ProfitSummaryBuilder()
            .AddCollections([Row(CircleA, "A", Guid.NewGuid(), 100m, 0m), Row(CircleB, "B", Guid.NewGuid(), 100m, 0m)])
            .AddOperatingExpenses([(CircleA, "A", 30m), (null, null, 999m)])
            .Build("2026-01", [], 0);

        Assert.Equal(["B", "A"], response.Circles.Select(c => c.CircleName));
        Assert.Equal(70m, response.Circles[1].Net);
        Assert.Equal(30m, response.Circles[1].LinkedExpenses);
        Assert.Equal(1029m, response.Dashboard.OtherExpenses);
    }

    [Fact]
    public void A_circle_known_only_from_expenses_gets_the_given_or_default_name()
    {
        var response = new ProfitSummaryBuilder()
            .AddAdvertising([(CircleA, "Ads only", 5m)])
            .AddTeacherPayByCircle([(CircleB, 8m)])
            .Build("2026-01", [], 0);

        Assert.Equal(["Ads only", ProfitSummaryBuilder.UnknownCircleName], response.Circles.Select(c => c.CircleName).OrderByDescending(n => n.Length));
    }

    [Fact]
    public void Teacher_lines_round_hours_and_average_rate_and_guard_zero_minutes()
    {
        var response = new ProfitSummaryBuilder().Build("2026-01",
        [
            new TeacherPayRow(Teacher, "Zero", 0, 0m, 0m),
            new TeacherPayRow(Guid.NewGuid(), "Busy", 3, 100m, 50m),
        ], 0);

        var busy = response.Teachers.Single(t => t.TeacherName == "Busy");
        Assert.Equal(1.67m, busy.Hours);
        Assert.Equal(30m, busy.AvgHourlyRate);
        Assert.Equal(0m, response.Teachers.Single(t => t.TeacherName == "Zero").AvgHourlyRate);
        Assert.Equal("Busy", response.Teachers[0].TeacherName);
    }

    [Fact]
    public void Collection_row_balance_never_goes_below_zero()
    {
        Assert.Equal(0m, Row(CircleA, "A", Guid.NewGuid(), 50m, 80m).Balance);
        Assert.Equal(20m, Row(CircleA, "A", Guid.NewGuid(), 100m, 80m).Balance);
    }
}
