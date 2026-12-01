using Dar.Common.Permissions;
using Dar.Modules.Meet.LiveKit;

namespace Dar.UnitTests.Meet;

public sealed class HostSeatJudgeTests
{
    private static readonly Guid Circle = Guid.NewGuid();
    private static readonly AccessScope Everything = AccessScope.AllScope;

    private static HostSeatFacts Facts(string[] permissions, AccessScope scope, bool active = true, bool locked = false,
        Guid? accountTeacher = null, Guid? circleTeacher = null) =>
        new(active, locked, permissions, accountTeacher, Circle, circleTeacher, scope);

    [Fact]
    public void A_supervisor_without_scope_rows_stays_host_of_every_circle() =>
        Assert.True(HostSeatJudge.StillHost(Facts(["supervisor.circles.read"], Everything)));

    [Fact]
    public void A_supervisor_restricted_after_joining_loses_the_seat() =>
        Assert.False(HostSeatJudge.StillHost(Facts(["supervisor.circles.read"], new AccessScope(false, [Guid.NewGuid()], []))));

    [Fact]
    public void A_supervisor_still_hosts_a_circle_inside_the_scope() =>
        Assert.True(HostSeatJudge.StillHost(Facts(["supervisor.circles.read"], new AccessScope(false, [Circle], []))));

    [Theory]
    [InlineData(false, false)]
    [InlineData(true, true)]
    public void A_disabled_or_locked_account_loses_the_seat(bool active, bool locked) =>
        Assert.False(HostSeatJudge.StillHost(Facts(["meet.manage"], Everything, active: active, locked: locked)));

    [Fact]
    public void The_circle_teacher_stays_host_and_a_replaced_teacher_does_not()
    {
        var teacher = Guid.NewGuid();
        var scope = new AccessScope(false, [], []);
        Assert.True(HostSeatJudge.StillHost(Facts(["dashboard.read"], scope, accountTeacher: teacher, circleTeacher: teacher)));
        Assert.False(HostSeatJudge.StillHost(Facts(["dashboard.read"], scope, accountTeacher: teacher, circleTeacher: Guid.NewGuid())));
    }
}
