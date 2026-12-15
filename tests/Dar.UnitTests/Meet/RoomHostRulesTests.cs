using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Modules.Meet.LiveKit;
using Microsoft.Extensions.Configuration;

namespace Dar.UnitTests.Meet;

public sealed class RoomHostRulesTests
{
    private static readonly Guid Circle = Guid.NewGuid();
    private static readonly Guid Teacher = Guid.NewGuid();

    private static ClaimsPrincipal With(params string[] permissions) => new(new ClaimsIdentity(
        permissions.Select(code => new Claim("permission", code)), "test"));

    private static AccessScope Only(Guid circle) => new(false, [circle], []);

    private static bool Hosts(ClaimsPrincipal who, AccessScope? scope, Guid? callerTeacher = null) =>
        LiveKitRoomPolicy.IsHostUser(who, Circle, Teacher, callerTeacher, scope);

    [Theory]
    [InlineData("supervisor.portal")]
    [InlineData("supervisor.students.read")]
    [InlineData("supervisor.attendance.correct")]
    public void ASupervisorHostsOnlyTheCirclesTheySupervise(string permission)
    {
        Assert.True(Hosts(With(permission), Only(Circle)));
        Assert.False(Hosts(With(permission), Only(Guid.NewGuid())));
        Assert.False(Hosts(With(permission), new AccessScope(false, [], [])));
        Assert.False(Hosts(With(permission), null));
    }

    [Fact]
    public void ASupervisorWithoutScopeRows_SupervisesEveryCircle() =>
        Assert.True(Hosts(With("supervisor.portal"), AccessScope.AllScope));

    [Fact]
    public void UsersManageHostsEveryRoom_WhileOtherAdminPermissionsRespectScope()
    {
        Assert.True(Hosts(With("users.manage"), null));
        foreach (var perm in new[] { "circles.edit", "attendance.edit", "meet.manage" })
        {
            Assert.True(Hosts(With(perm), AccessScope.AllScope));
            Assert.True(Hosts(With(perm), Only(Circle)));
            Assert.False(Hosts(With(perm), Only(Guid.NewGuid())));
            Assert.False(Hosts(With(perm), null));
        }
    }

    [Fact]
    public void TheTeacherHostsTheirOwnCircle_AndNobodyElseDoes()
    {
        Assert.True(Hosts(With("teacher.portal"), null, Teacher));
        Assert.False(Hosts(With("teacher.portal"), null, Guid.NewGuid()));
        // A scope alone, without a supervisor permission, gives nothing.
        Assert.False(Hosts(With("account.password.self"), AccessScope.AllScope));
    }

    [Fact]
    public void EachPersonHasTheirOwnAllowance()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Meet:LiveRateLimit:ChatPerUserPerMinute"] = "2",
            ["Meet:LiveRateLimit:BoardWritesPerUserPerMinute"] = "1",
        }).Build();
        using var limits = new LiveUserRateLimits(configuration);
        var (first, second) = (Guid.NewGuid(), Guid.NewGuid());

        Assert.True(limits.TryChat(first));
        Assert.True(limits.TryChat(first));
        Assert.False(limits.TryChat(first));
        Assert.True(limits.TryChat(second));
        // Drawing is counted apart from chatting, and reading apart from saving.
        Assert.True(limits.TryWriteBoard(first));
        Assert.False(limits.TryWriteBoard(first));
        Assert.True(limits.TryReadBoard(first));
    }

    [Fact]
    public void StateCommandsAndAssetsAreCountedPerSeat()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Meet:LiveRateLimit:StateReadsPerUserPerMinute"] = "1",
            ["Meet:LiveRateLimit:StateWritesPerUserPerMinute"] = "1",
            ["Meet:LiveRateLimit:CommandsPerUserPerMinute"] = "1",
            ["Meet:LiveRateLimit:AssetUploadsPerUserPerMinute"] = "1",
            ["Meet:LiveRateLimit:AssetReadsPerUserPerMinute"] = "1",
        }).Build();
        using var limits = new LiveUserRateLimits(configuration);
        var (noisy, quiet) = (Guid.NewGuid(), Guid.NewGuid());

        Assert.True(limits.TryReadState(noisy)); Assert.False(limits.TryReadState(noisy));
        Assert.True(limits.TryWriteState(noisy)); Assert.False(limits.TryWriteState(noisy));
        Assert.True(limits.TryCommand(noisy)); Assert.False(limits.TryCommand(noisy));
        Assert.True(limits.TryUploadAsset(noisy)); Assert.False(limits.TryUploadAsset(noisy));
        Assert.True(limits.TryReadAsset(noisy)); Assert.False(limits.TryReadAsset(noisy));
        // Only the noisy seat is refused.
        Assert.True(limits.TryReadState(quiet));
        Assert.True(limits.TryCommand(quiet));
    }
}
