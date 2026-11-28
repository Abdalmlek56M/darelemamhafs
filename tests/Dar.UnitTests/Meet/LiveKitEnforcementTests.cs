using Dar.Modules.Meet.LiveKit;
using static Dar.Modules.Meet.LiveKit.LiveKitSeatEnforcer;

namespace Dar.UnitTests.Meet;

public sealed class LiveKitEnforcementTests
{
    private static RoomSeat Seat(string status, params string[] allowed) =>
        new(Guid.NewGuid(), "dar-zz", Guid.NewGuid(), status, allowed);

    [Theory]
    [InlineData("pending")]
    [InlineData("denied")]
    [InlineData("banned")]
    public void Anyone_the_host_has_not_admitted_is_removed(string status) =>
        Assert.Equal(Verdict.Remove, Judge(Seat(status, "microphone"), new LiveParticipantInfo("u", false, [])));

    [Theory]
    [InlineData(true, "camera,microphone", Verdict.Allowed)]
    [InlineData(true, "camera", Verdict.Allowed)]
    [InlineData(true, "camera,microphone,screen_share", Verdict.Restrict)]
    [InlineData(true, "", Verdict.Restrict)]
    [InlineData(false, "", Verdict.Allowed)]
    public void An_admitted_seat_may_not_publish_more_than_it_is_granted(bool canPublish, string sources, Verdict expected)
    {
        var live = new LiveParticipantInfo("u", canPublish, sources.Split(',', StringSplitOptions.RemoveEmptyEntries));
        Assert.Equal(expected, Judge(Seat("admitted", "camera", "microphone"), live));
    }

    [Theory]
    [InlineData("""{"participants":[{"identity":"a","permission":{"canPublish":true,"canPublishSources":["MICROPHONE"]}}]}""")]
    [InlineData("""{"participants":[{"identity":"a","permission":{"can_publish":true,"can_publish_sources":["MICROPHONE"]}}]}""")]
    public void Reads_the_participant_list_in_either_naming_style(string json)
    {
        var participant = Assert.Single(LiveParticipantInfo.ParseList(json));
        Assert.Equal("a", participant.Identity);
        Assert.True(participant.CanPublish);
        Assert.Equal(["microphone"], participant.Sources);
    }
}
