using System.Text.Json;
using Dar.Modules.Meet.LiveKit;
using Npgsql;

namespace Dar.IntegrationTests.Meet;

/// <summary>
/// Shared state, board, circle rules and attendance against the real schema.
/// Requires DAR_TEST_DATABASE pointing at a disposable database.
/// </summary>
public sealed class RoomExperienceTests : IAsyncLifetime
{
    private readonly LiveKitRoomSeed seed = new();

    public Task InitializeAsync() => seed.CreateAsync();

    public Task DisposeAsync() => seed.DisposeAsync();

    private const string Rect = """{"type":"rect","color":"#000","width":4,"x1":0,"y1":0,"x2":9,"y2":9}""";

    private static BoardOperation Put(string id, string json = Rect) =>
        new("put", id, "board", JsonDocument.Parse(json).RootElement.Clone());

    [Fact]
    public async Task TurningADrawingIntoAPictureNeedsTheFilesPermission()
    {
        if (seed.Db is null) return;
        var board = new BoardRepository(seed.Db);
        var states = new RoomStateRepository(seed.Db);
        var student = await CallerAsync(host: false);
        await states.UpdateAsync(seed.RoomId, s => RoomStateRules.Apply(s, new RoomStateChange(DrawMode: "everyone")), default);
        var asset = await new BoardAssetRepository(seed.Db).AddAsync(seed.RoomId, seed.UserId, "image/png", [1], default);
        var picture = $$"""{"type":"image","assetId":"{{asset}}","x":0,"y":0,"w":10,"h":10}""";
        await board.ApplyAsync(student, [Put("mine")], default);

        var swapped = await board.ApplyAsync(student, [Put("mine", picture)], default);
        await states.UpdateAsync(seed.RoomId, s => RoomStateRules.Apply(
            s, new RoomStateChange(Grant: new GrantChange(seed.UserId.ToString(), "files", true))), default);
        var allowed = await board.ApplyAsync(student, [Put("mine", picture)], default);
        await states.UpdateAsync(seed.RoomId, s => RoomStateRules.Apply(
            s, new RoomStateChange(Grant: new GrantChange(seed.UserId.ToString(), "files", false))), default);
        // Moving a picture already placed is drawing, not sharing another file.
        var moved = await board.ApplyAsync(student, [Put("mine", picture.Replace("\"x\":0", "\"x\":5"))], default);

        Assert.Equal(BoardRefusal.NotAllowed, swapped.Refusal);
        Assert.Null(allowed.Refusal);
        Assert.Null(moved.Refusal);
    }

    private async Task<RoomCaller> CallerAsync(bool host)
    {
        var rooms = new LiveKitRoomRepository(seed.Db!);
        var seat = await seed.Participants.UpsertParticipantOnTokenRequestAsync(
            seed.RoomId, seed.UserId, host ? "host" : "participant", false, default);
        return new RoomCaller((await rooms.GetRoomByInviteCodeAsync(seed.InviteCode, default))!, seat, host);
    }

    [Fact]
    public async Task SharedStateIsVersionedAndSurvivesReading()
    {
        if (seed.Db is null) return;
        var states = new RoomStateRepository(seed.Db);
        await states.UpdateAsync(seed.RoomId, s => RoomStateRules.Apply(s, new RoomStateChange(ChatLocked: true)), default);
        await states.UpdateAsync(seed.RoomId, s => RoomStateRules.Apply(s, new RoomStateChange(DrawMode: "everyone")), default);

        var read = await states.GetAsync(seed.RoomId, default);

        Assert.Equal(2, read.Version);
        Assert.True(read.State.Chat.Locked);
        Assert.Equal("everyone", read.State.Board.Mode);
    }

    [Fact]
    public async Task TheBoardRefusesAWriterWithoutPermission_ThenAcceptsThemOnceAllowed()
    {
        if (seed.Db is null) return;
        var board = new BoardRepository(seed.Db);
        var student = await CallerAsync(host: false);

        var refused = await board.ApplyAsync(student, [Put("one")], default);
        await new RoomStateRepository(seed.Db).UpdateAsync(
            seed.RoomId, s => RoomStateRules.Apply(s, new RoomStateChange(DrawMode: "everyone")), default);
        var accepted = await board.ApplyAsync(student, [Put("one"), Put("two")], default);

        Assert.Equal(BoardRefusal.NotAllowed, refused.Refusal);
        Assert.Equal(1, accepted.Changes!.Rev);
        Assert.Equal(2, (await board.ReadSinceAsync(seed.RoomId, 0, default)).Objects.Count);
    }

    [Fact]
    public async Task AStudentCannotChangeSomeoneElsesObject_AndABadBatchChangesNothing()
    {
        if (seed.Db is null) return;
        var board = new BoardRepository(seed.Db);
        var host = await CallerAsync(host: true);
        await board.ApplyAsync(host, [Put("theirs")], default);
        await new RoomStateRepository(seed.Db).UpdateAsync(
            seed.RoomId, s => RoomStateRules.Apply(s, new RoomStateChange(DrawMode: "everyone")), default);
        var student = host with { IsHost = false, Seat = host.Seat with { UserId = Guid.NewGuid() } };

        var result = await board.ApplyAsync(student, [Put("mine"), new BoardOperation("delete", "theirs")], default);

        Assert.Equal(BoardRefusal.NotYours, result.Refusal);
        var stored = await board.ReadSinceAsync(seed.RoomId, 0, default);
        Assert.Equal("theirs", Assert.Single(stored.Objects).Id);
    }

    [Fact]
    public async Task DeletionsReachSomeoneWhoAsksForChanges_AndEndingTheRoomRemovesTheBoard()
    {
        if (seed.Db is null) return;
        var board = new BoardRepository(seed.Db);
        var host = await CallerAsync(host: true);
        var first = await board.ApplyAsync(host, [Put("one")], default);
        await board.ClearAsync(seed.RoomId, "board", default);

        var missed = await board.ReadSinceAsync(seed.RoomId, first.Changes!.Rev, default);
        Assert.True(Assert.Single(missed.Objects).Deleted);
        Assert.Empty((await board.ReadSinceAsync(seed.RoomId, 0, default)).Objects);

        await board.ApplyAsync(host, [Put("two")], default);
        await new LiveKitRoomRepository(seed.Db).EndRoomAsync(seed.RoomId, default);
        Assert.Empty((await board.ReadSinceAsync(seed.RoomId, 0, default)).Objects);
    }

    [Fact]
    public async Task MeetingTimeIsAttributedToTheRunningSession()
    {
        if (seed.Db is null) return;
        var sessionId = await SeedRunningSessionAsync();
        await CallerAsync(host: false);
        await seed.Participants.RecordAttendanceEventAsync(seed.RoomId, seed.UserId, "join", default);
        await ExecuteAsync($"UPDATE livekit_room_participants SET last_joined_at = now() - interval '5 minutes' WHERE room_id = '{seed.RoomId}';");
        await seed.Participants.RecordAttendanceEventAsync(seed.RoomId, seed.UserId, "heartbeat", default);

        await using var cmd = seed.Db.CreateCommand($"""
            SELECT a.attended_seconds, r.session_id FROM livekit_session_attendance a
            JOIN livekit_rooms r ON r.id = a.room_id WHERE a.session_id = '{sessionId}';
            """);
        await using var reader = await cmd.ExecuteReaderAsync();
        Assert.True(await reader.ReadAsync());
        Assert.InRange(reader.GetInt32(0), 299, 310);
        Assert.Equal(sessionId, reader.GetGuid(1));
    }

    [Fact]
    public async Task LiveRoomsCountFreshSeats_AndTheHomeListNeedsTheAdminsChoice()
    {
        if (seed.Db is null) return;
        var circles = new CircleRoomRepository(seed.Db);
        await CallerAsync(host: false);
        await seed.Participants.RecordAttendanceEventAsync(seed.RoomId, seed.UserId, "join", default);

        Assert.Equal(1, await circles.CountConnectedAsync(seed.RoomId, default));
        Assert.Empty(await circles.ListLiveAsync(seed.RoomId, default, listedOnly: true));
        await circles.SaveSettingsAsync(seed.CircleId, new CircleRoomSettings("scheduled", true), seed.UserId, default);
        Assert.Single(await circles.ListLiveAsync(seed.RoomId, default, listedOnly: true));
        // Scheduled with no appointments: there is no time at which it may be started.
        Assert.False(await circles.MayStartNowAsync(seed.CircleId, default));

        await ExecuteAsync($"UPDATE livekit_room_participants SET updated_at = now() - interval '10 minutes' WHERE room_id = '{seed.RoomId}';");
        await new LiveKitRoomJanitor(seed.Db, null!).CloseStaleSeatsAsync(default);
        Assert.False((await seed.Participants.GetParticipantAsync(seed.RoomId, seed.UserId, default))!.IsConnected);
    }

    [Theory]
    [InlineData("1 minute", true)]
    [InlineData("2 hours", false)]
    public async Task ARecentlyEndedMeetingIsClosedAgainInLiveKit(string ago, bool closed)
    {
        if (seed.Db is null) return;
        await ExecuteAsync($"UPDATE livekit_rooms SET status = 'ended', ended_at = now() - interval '{ago}' WHERE id = '{seed.RoomId}';");
        var calls = new RecordingLiveKit();

        await new LiveKitRoomJanitor(seed.Db, calls.Client()).DeleteEndedRoomsAsync(default);

        Assert.Equal(closed, calls.Calls.Any(call => call.StartsWith("DeleteRoom") && call.Contains(seed.RoomName)));
    }

    private async Task<Guid> SeedRunningSessionAsync()
    {
        var (teacher, slot, session) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await ExecuteAsync($"""
            INSERT INTO teachers(id, teacher_code, full_name) VALUES ('{teacher}', 'ZZ{seed.InviteCode}', 'ZZ-TEST');
            INSERT INTO circle_schedule_slots(id, circle_id, day_of_week, starts_at) VALUES ('{slot}', '{seed.CircleId}', 0, '18:00');
            INSERT INTO teacher_sessions(id, teacher_id, circle_id, schedule_slot_id, session_date, started_at, scheduled_duration_minutes)
            VALUES ('{session}', '{teacher}', '{seed.CircleId}', '{slot}', current_date, now(), 60);
            """);
        return session;
    }

    private async Task ExecuteAsync(string sql)
    {
        await using var cmd = seed.Db!.CreateCommand(sql);
        await cmd.ExecuteNonQueryAsync();
    }
}
