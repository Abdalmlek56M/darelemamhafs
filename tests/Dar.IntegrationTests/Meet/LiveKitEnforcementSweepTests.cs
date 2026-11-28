using System.Net;
using System.Text;
using Dar.Modules.Meet.LiveKit;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dar.IntegrationTests.Meet;

/// <summary>
/// The sweep against the real schema and a stand-in for LiveKit's RoomService.
/// Requires DAR_TEST_DATABASE pointing at a disposable database.
/// </summary>
public sealed class LiveKitEnforcementSweepTests : IAsyncLifetime
{
    private readonly LiveKitRoomSeed seed = new();

    public Task InitializeAsync() => seed.CreateAsync();

    public Task DisposeAsync() => seed.DisposeAsync();

    [Theory]
    [InlineData("remove")]
    [InlineData("ban")]
    [InlineData("deny")]
    public async Task SomeoneTheHostPutOut_IsRemovedAgainWhenTheyReconnect(string action)
    {
        if (seed.Db is null) return;
        await JoinThenAsync(action);

        var calls = await SweepAsync("""{"canPublish":true,"canPublishSources":["MICROPHONE"]}""");

        Assert.Contains(calls, call => call.StartsWith("RemoveParticipant") && call.Contains(seed.UserId.ToString()));
    }

    [Fact]
    public async Task AMutedStudentReconnectingWithAnOldToken_LosesTheMicrophoneAgain()
    {
        if (seed.Db is null) return;
        await JoinThenAsync("mute");

        var calls = await SweepAsync("""{"canPublish":true,"canPublishSources":["CAMERA","MICROPHONE"]}""");

        var update = Assert.Single(calls, call => call.StartsWith("UpdateParticipant"));
        Assert.Contains("CAMERA", update);
        Assert.DoesNotContain("MICROPHONE", update);
    }

    [Fact]
    public async Task AnAdmittedStudentWithinTheirGrant_IsLeftAlone()
    {
        if (seed.Db is null) return;
        await JoinThenAsync(null);

        var calls = await SweepAsync("""{"canPublish":true,"canPublishSources":["CAMERA","MICROPHONE"]}""");

        Assert.DoesNotContain(calls, call => call.StartsWith("RemoveParticipant") || call.StartsWith("UpdateParticipant"));
    }

    [Fact]
    public async Task ClosingTheRoomToGuests_PutsOutTheGuestsInside()
    {
        if (seed.Db is null) return;
        var guests = new LiveKitGuestRepository(seed.Db, seed.Participants);
        var (_, guestId) = await guests.EnterAsync(seed.RoomId, "ZZ-TEST ضيف", "key-hash", "network-hash", default);
        await seed.Participants.ModerateParticipantAsync(seed.RoomId, guestId, "admit", default);

        // The room's guest switch is off in the seed, as after the host turns it off.
        var calls = await SweepAsync("""{"canPublish":true,"canPublishSources":["MICROPHONE"]}""", guestId);

        Assert.Contains(calls, call => call.StartsWith("RemoveParticipant") && call.Contains(guestId.ToString()));
    }

    private async Task JoinThenAsync(string? hostAction)
    {
        await seed.Participants.UpsertParticipantOnTokenRequestAsync(seed.RoomId, seed.UserId, "participant", false, CancellationToken.None);
        if (hostAction is not null)
            await seed.Participants.ModerateParticipantAsync(seed.RoomId, seed.UserId, hostAction, CancellationToken.None);
    }

    private async Task<List<string>> SweepAsync(string permissionJson, Guid? identity = null)
    {
        var list = $$"""{"participants":[{"identity":"{{identity ?? seed.UserId}}","permission":{{permissionJson}}}]}""";
        var handler = new RoomServiceStub(seed.RoomName, list);
        var options = new LiveKitOptions("https://lk.example.test", "devkey", "devsecret-at-least-32-characters-long");
        var server = new LiveKitServerClient(handler, options, new LiveKitTokenService(options), NullLogger<LiveKitServerClient>.Instance);
        var enforcer = new LiveKitSeatEnforcer(new LiveKitEnforcementRepository(seed.Db!), server);
        await enforcer.SweepAsync(CancellationToken.None);
        return handler.Calls;
    }

    /// <summary>Answers for this test's room only; other rooms in the shared database look empty.</summary>
    private sealed class RoomServiceStub(string roomName, string participantList) : HttpMessageHandler, IHttpClientFactory
    {
        public List<string> Calls { get; } = [];

        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var method = request.RequestUri!.Segments[^1];
            var body = await request.Content!.ReadAsStringAsync(ct);
            var mine = body.Contains(roomName, StringComparison.Ordinal);
            if (mine) Calls.Add($"{method} {body}");
            var reply = mine && method == "ListParticipants" ? participantList : "{}";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(reply, Encoding.UTF8, "application/json") };
        }
    }
}
