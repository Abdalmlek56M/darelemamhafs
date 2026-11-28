using Dar.Modules.Meet.LiveKit;

namespace Dar.IntegrationTests.Meet;

/// <summary>
/// Waiting room, removal, denial and ban rules against the real schema.
/// Requires DAR_TEST_DATABASE pointing at a disposable database.
/// </summary>
public sealed class LiveKitAdmissionTests : IAsyncLifetime
{
    private readonly LiveKitRoomSeed seed = new();
    private Guid roomId => seed.RoomId;
    private Guid userId => seed.UserId;
    private LiveKitParticipantRepository repo => seed.Participants;

    public Task InitializeAsync() => seed.CreateAsync();

    public Task DisposeAsync() => seed.DisposeAsync();

    [Fact]
    public async Task Removed_WaitingRoomOn_ComesBackOnlyThroughTheWaitingRoom()
    {
        if (seed.Db is null) return;
        await JoinAsync(waitingRoom: true);
        await HostAsync("admit");
        await HostAsync("remove");

        var removed = await ReadAsync();
        Assert.True(removed.Removed);
        Assert.False(removed.IsWaiting);

        var again = await JoinAsync(waitingRoom: true);
        Assert.Equal("pending", again.AdmissionStatus);
        Assert.True(again.IsWaiting);
    }

    [Fact]
    public async Task Removed_WaitingRoomOff_StaysOutUntilTheHostAdmits()
    {
        if (seed.Db is null) return;
        await JoinAsync(waitingRoom: false);
        await HostAsync("remove");

        Assert.Equal("pending", (await JoinAsync(waitingRoom: false)).AdmissionStatus);

        await HostAsync("admit");
        var back = await JoinAsync(waitingRoom: false);
        Assert.Equal("admitted", back.AdmissionStatus);
        Assert.False(back.Removed);
    }

    [Fact]
    public async Task Removed_ThenDenied_IsNotLetInByClosingTheWaitingRoom()
    {
        if (seed.Db is null) return;
        await JoinAsync(waitingRoom: true);
        await HostAsync("remove");
        await JoinAsync(waitingRoom: true);
        await HostAsync("deny");

        Assert.Equal("denied", (await JoinAsync(waitingRoom: false)).AdmissionStatus);
    }

    [Fact]
    public async Task Denied_StaysDeniedWhileWaitingRoomOn_ThenEntersWhenItCloses()
    {
        if (seed.Db is null) return;
        await JoinAsync(waitingRoom: true);
        await HostAsync("deny");

        Assert.Equal("denied", (await JoinAsync(waitingRoom: true)).AdmissionStatus);
        Assert.Equal("admitted", (await JoinAsync(waitingRoom: false)).AdmissionStatus);
    }

    [Fact]
    public async Task Denied_CanBeAdmittedByTheHost()
    {
        if (seed.Db is null) return;
        await JoinAsync(waitingRoom: true);
        await HostAsync("deny");
        await HostAsync("admit");

        Assert.Equal("admitted", (await JoinAsync(waitingRoom: true)).AdmissionStatus);
    }

    [Fact]
    public async Task Banned_StaysBannedEvenWhenTheWaitingRoomCloses()
    {
        if (seed.Db is null) return;
        await JoinAsync(waitingRoom: false);
        await HostAsync("ban");

        Assert.Equal("banned", (await JoinAsync(waitingRoom: false)).AdmissionStatus);
    }

    [Fact]
    public async Task Waiting_ExpiresWhenThePageStopsAsking()
    {
        if (seed.Db is null) return;
        Assert.True((await JoinAsync(waitingRoom: true)).IsWaiting);

        await using var age = seed.Db.CreateCommand(
            "UPDATE livekit_room_participants SET last_requested_at = now() - interval '5 minutes' WHERE room_id = @r;");
        age.Parameters.AddWithValue("r", roomId);
        await age.ExecuteNonQueryAsync();

        Assert.False((await ReadAsync()).IsWaiting);
    }

    [Fact]
    public async Task SpeakPermission_FollowsTheHostAndSurvivesRejoining()
    {
        if (seed.Db is null) return;
        Assert.False((await JoinAsync(waitingRoom: false)).SpeakAllowed);

        await HostAsync("unmute");
        var allowed = await JoinAsync(waitingRoom: false);
        Assert.True(allowed.SpeakAllowed);
        Assert.False(allowed.MutedByHost);

        await HostAsync("mute");
        var muted = await JoinAsync(waitingRoom: false);
        Assert.False(muted.SpeakAllowed);
        Assert.True(muted.MutedByHost);
    }

    [Theory]
    [InlineData("remove")]
    [InlineData("deny")]
    [InlineData("ban")]
    public async Task SpeakPermission_IsWithdrawnWhenTheHostPutsSomeoneOut(string action)
    {
        if (seed.Db is null) return;
        await JoinAsync(waitingRoom: false);
        await HostAsync("unmute");
        await HostAsync(action);

        Assert.False((await ReadAsync()).SpeakAllowed);
    }

    private Task<ParticipantStateRecord> JoinAsync(bool waitingRoom) =>
        repo.UpsertParticipantOnTokenRequestAsync(roomId, userId, "participant", waitingRoom, CancellationToken.None);

    private Task HostAsync(string action) =>
        repo.ModerateParticipantAsync(roomId, userId, action, CancellationToken.None);

    private async Task<ParticipantStateRecord> ReadAsync() =>
        (await repo.GetParticipantAsync(roomId, userId, CancellationToken.None))!;
}
