using Dar.Modules.Auditing.Persistence;

namespace Dar.UnitTests.Auditing;

/// <summary>Pins the reset-candidate kinds to what the legacy API served (routes, permissions, scope rules).</summary>
public sealed class ResetCandidateCatalogTests
{
    public static TheoryData<string, string, bool> Kinds => new()
    {
        { "teacher-attendance", "attendance.read", true },
        { "student-attendance", "attendance.read", true },
        { "schedule-slots", "schedule.read", true },
        { "monthly-charges", "finance.read", true },
        { "payments", "finance.read", true },
        { "advertising-expenses", "finance.read", true },
        { "operating-expenses", "finance.read", true },
        { "general-operating-expenses", "finance.read", false },
        { "collection-reports", "finance.read", false },
    };

    [Theory]
    [MemberData(nameof(Kinds))]
    public void Each_kind_keeps_its_legacy_permission_and_scope_rule(string entity, string permission, bool circleLinked)
    {
        var source = ResetCandidateCatalog.Find(entity);
        Assert.NotNull(source);
        Assert.Equal(permission, source.ReadPermission);
        Assert.Equal(circleLinked, source.CircleLinked);
    }

    [Theory]
    [MemberData(nameof(Kinds))]
    public void The_sql_has_no_order_by_so_the_scope_filter_and_paging_can_wrap_it(string entity, string _, bool circleLinked)
    {
        var source = ResetCandidateCatalog.Find(entity)!;
        Assert.DoesNotContain("ORDER BY", source.Sql, StringComparison.OrdinalIgnoreCase);
        Assert.StartsWith("ORDER BY", source.OrderBy);
        // The restricted-account filter names the circle alias "c", so circle-linked kinds must join it.
        if (circleLinked) Assert.Matches(@"circles\s+c\b", source.Sql);
    }

    [Fact]
    public void Unknown_kinds_are_not_found()
    {
        Assert.Null(ResetCandidateCatalog.Find("nope"));
        Assert.Null(ResetCandidateCatalog.Find("Payments"));
    }
}
