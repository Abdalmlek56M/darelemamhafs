using System.Text.Json;
using Dar.Modules.Meet.LiveKit;

namespace Dar.UnitTests.Meet;

public sealed class RoomExperienceRulesTests
{
    private static readonly string Person = Guid.NewGuid().ToString();

    private static SeatPermissions Student(RoomState state, bool guest = false, bool children = false, bool roomShare = false) =>
        SeatPermissions.Resolve(state, Person, isHost: false, guest, children, roomShare);

    private static RoomState Apply(RoomState state, RoomStateChange change) => RoomStateRules.Apply(state, change);

    [Fact]
    public void ByDefaultOnlyTheHostWritesAndNobodyElseAddsFiles()
    {
        Assert.Equal(new SeatPermissions(false, false, false, false), Student(new RoomState()));
        Assert.Equal(SeatPermissions.Host, SeatPermissions.Resolve(new RoomState(), Person, true, false, true, false));
    }

    [Fact]
    public void EveryoneModeLeavesGuestsOutUntilTheHostNamesThem()
    {
        var state = Apply(new RoomState(), new RoomStateChange(DrawMode: "everyone"));
        Assert.True(Student(state).Draw);
        Assert.False(Student(state, guest: true).Draw);

        var named = Apply(state, new RoomStateChange(Grant: new GrantChange(Person, "draw", true)));
        Assert.True(Student(named, guest: true).Draw);
    }

    [Fact]
    public void NamingOnePersonSwitchesHostOnlyToSelected_AndRevokingWorksLive()
    {
        var granted = Apply(new RoomState(), new RoomStateChange(Grant: new GrantChange(Person, "draw", true)));
        Assert.Equal("selected", granted.Board.Mode);
        Assert.True(Student(granted).Draw);
        Assert.False(Student(granted).Annotate);

        var revoked = Apply(granted, new RoomStateChange(Grant: new GrantChange(Person, "draw", false)));
        Assert.False(Student(revoked).Draw);
    }

    [Fact]
    public void ChoosingAModeForgetsEarlierPersonalChoicesForThatSurfaceOnly()
    {
        var state = Apply(new RoomState(), new RoomStateChange(Grant: new GrantChange(Person, "draw", false)));
        state = Apply(state, new RoomStateChange(Grant: new GrantChange(Person, "files", true)));
        state = Apply(state, new RoomStateChange(DrawMode: "everyone"));

        Assert.True(Student(state).Draw);
        Assert.True(Student(state).Files);
    }

    [Fact]
    public void PersonalGuestShareNeverEnablesFilesOrOverridesChildrenRestrictions()
    {
        var state = Apply(new RoomState(), new RoomStateChange(Grant: new GrantChange(Person, "share", true)));
        state = Apply(state, new RoomStateChange(Grant: new GrantChange(Person, "files", true)));

        Assert.True(Student(state).Share);
        Assert.True(Student(state, guest: true).Share);
        Assert.False(Student(state, guest: true).Files);
        var childGuest = Student(state, guest: true, children: true, roomShare: true);
        Assert.False(childGuest.Share || childGuest.Files);
        var revoked = Apply(state, new RoomStateChange(Grant: new GrantChange(Person, "share", false)));
        Assert.False(Student(revoked, guest: true, roomShare: true).Share);
        Assert.False(Student(state, children: true).Share || Student(state, children: true).Files);
        Assert.DoesNotContain("screen_share", LiveKitRoomPolicy.ResolvePublishSources(
            false, isChildrenCircle: true, true, false, true, false, shareGrant: true));
    }

    [Theory]
    [InlineData(true, null, false, false)]
    [InlineData(false, true, false, true)]
    [InlineData(true, false, false, false)]
    [InlineData(true, true, true, false)]
    public void GuestPublishingMatchesThePersonalGrant(bool roomShare, bool? grant, bool children, bool expected)
    {
        var state = new RoomState();
        if (grant.HasValue)
            state = Apply(state, new RoomStateChange(Grant: new GrantChange(Person, "share", grant.Value)));
        Assert.Equal(expected, Student(state, guest: true, children, roomShare).Share);
        var sources = LiveKitRoomPolicy.ResolvePublishSources(false, children, roomShare, false, true, isGuest: true, shareGrant: grant);
        Assert.Equal(expected, sources.Contains("screen_share"));
        Assert.Equal(expected, sources.Contains("screen_share_audio"));
    }

    [Fact]
    public void APersonalShareChoiceOverridesTheRoomRule()
    {
        Assert.Contains("screen_share_audio", LiveKitRoomPolicy.ResolvePublishSources(
            false, false, false, false, false, false, shareGrant: true));
        Assert.DoesNotContain("screen_share", LiveKitRoomPolicy.ResolvePublishSources(
            false, false, true, false, false, false, shareGrant: false));
    }

    [Fact]
    public void PinChangesAndUnpinReturnsToNothingPinned()
    {
        var pinned = Apply(new RoomState(), new RoomStateChange(Pin: new RoomPin(Person, "screen")));
        var untouched = Apply(pinned, new RoomStateChange(ChatLocked: true));

        Assert.Equal("screen", untouched.Pin!.Kind);
        Assert.True(untouched.Chat.Locked);
        Assert.Null(Apply(untouched, new RoomStateChange(Unpin: true)).Pin);
        Assert.Equal(untouched.Serialize(), RoomState.Parse(untouched.Serialize()).Serialize());
    }

    [Theory]
    [InlineData("white", true)]
    [InlineData("dark", true)]
    [InlineData("#1a2B3c", true)]
    [InlineData("red; background:url(x)", false)]
    public void OnlyKnownBackgroundsAreAccepted(string background, bool accepted) =>
        Assert.Equal(accepted, RoomStateRules.Validate(new RoomStateChange(Background: background)) is null);

    [Fact]
    public void MalformedPinsGrantsAndModesAreRefused()
    {
        Assert.NotNull(RoomStateRules.Validate(new RoomStateChange(Pin: new RoomPin("x", "person"))));
        Assert.NotNull(RoomStateRules.Validate(new RoomStateChange(DrawMode: "all")));
        Assert.NotNull(RoomStateRules.Validate(new RoomStateChange(Grant: new GrantChange(Person, "admin", true))));
    }

    private static BoardOperation Put(string json, string layer = "board", string id = "a1") =>
        new("put", id, layer, JsonDocument.Parse(json).RootElement.Clone());

    private const string Path = """{"type":"path","tool":"pen","color":"#000","width":4,"points":[1,2]}""";
    private const string Rect = """{"type":"rect","color":"#000","width":4,"x1":0,"y1":0,"x2":9,"y2":9}""";

    [Theory]
    [InlineData("""{"type":"path","tool":"pen","color":"#000","width":4}""")]
    [InlineData("""{"type":"path","tool":"pen","color":"#000","width":4,"points":[1]}""")]
    [InlineData("""{"type":"path","tool":"pen","color":"#000","width":4,"points":[1,"2"]}""")]
    [InlineData("""{"type":"path","tool":"spray","color":"#000","width":4,"points":[1,2]}""")]
    [InlineData("""{"type":"rect","color":"#000","width":4,"x1":0,"y1":0,"x2":9}""")]
    [InlineData("""{"type":"rect","color":"#000","width":4,"x1":1e300,"y1":0,"x2":9,"y2":9}""")]
    [InlineData("""{"type":"line","color":"#000","width":0,"x1":0,"y1":0,"x2":9,"y2":9}""")]
    [InlineData("""{"type":"text","color":"#000","size":20,"x":0,"y":0,"text":7}""")]
    [InlineData("""{"type":"image","assetId":"2b0f7a34-1111-4222-8333-944455556666","x":0,"y":0,"w":-1,"h":5}""")]
    public void AnObjectThatCannotBeDrawnIsRefused(string json) => Assert.NotNull(BoardRules.Validate([Put(json)]));

    [Fact]
    public void TheBoardAcceptsKnownObjectsOnKnownLayers()
    {
        Assert.Null(BoardRules.Validate([Put(Path), new BoardOperation("delete", "a2")]));
        Assert.Null(BoardRules.Validate([Put(Rect, "screen:TR_abc")]));
        Assert.NotNull(BoardRules.Validate([Put("""{"type":"script"}""")]));
        Assert.NotNull(BoardRules.Validate([Put(Rect, "elsewhere")]));
        Assert.NotNull(BoardRules.Validate([Put("""{"type":"image","assetId":"nope"}""")]));
        Assert.NotNull(BoardRules.Validate([Put($$"""{"type":"text","text":"{{new string('a', 1001)}}"}""")]));
        Assert.NotNull(BoardRules.Validate([]));
    }

    [Fact]
    public void ImageTypesAreReadFromTheBytes()
    {
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0, 0, 0, 0, 0, 0, 0, 0];
        Assert.Equal("image/png", BoardAssetRepository.SniffImageType(png));
        Assert.Null(BoardAssetRepository.SniffImageType("<svg onload=alert(1)>"u8));
    }

    [Theory]
    [InlineData("2026-11-29T17:50", true)]   // Sunday, ten minutes early
    [InlineData("2026-11-29T19:10", true)]   // just after the lesson
    [InlineData("2026-11-29T17:30", false)]
    [InlineData("2026-11-29T19:30", false)]
    [InlineData("2026-11-30T18:30", false)]  // Monday
    public void AScheduledRoomStartsOnlyAroundItsWeeklyAppointment(string now, bool allowed) =>
        Assert.Equal(allowed, RoomSchedule.IsWithinWindow(
            [new WeeklySlot(0, new TimeOnly(18, 0), 60)], DateTime.Parse(now)));

    [Fact]
    public void AnAppointmentAroundMidnightCoversBothDays()
    {
        WeeklySlot[] saturdayNight = [new(6, new TimeOnly(23, 30), 60)];
        Assert.True(RoomSchedule.IsWithinWindow(saturdayNight, DateTime.Parse("2026-11-29T00:20")));
        WeeklySlot[] sundayMidnight = [new(0, new TimeOnly(0, 5), 60)];
        Assert.True(RoomSchedule.IsWithinWindow(sundayMidnight, DateTime.Parse("2026-11-28T23:55")));
    }
}
