using System.Text.Json;
using Dar.Modules.Meet.LiveKit;

namespace Dar.IntegrationTests.Meet;

/// <summary>
/// Deleted drawings, trashed appointments and children circles against the real schema.
/// Requires DAR_TEST_DATABASE pointing at a disposable database.
/// </summary>
public sealed class RoomBoardAndListingTests : IAsyncLifetime
{
    private readonly LiveKitRoomSeed seed = new();

    public Task InitializeAsync() => seed.CreateAsync();

    public Task DisposeAsync() => seed.DisposeAsync();

    private static BoardOperation Put(string id) => new("put", id, "board", JsonDocument.Parse(
        """{"type":"rect","color":"#000","width":4,"x1":0,"y1":0,"x2":9,"y2":9}""").RootElement.Clone());

    [Fact]
    public async Task OnlyTheHostBringsBackWhatWasDeletedOrCleared()
    {
        if (seed.Db is null) return;
        var board = new BoardRepository(seed.Db);
        var seat = await seed.Participants.UpsertParticipantOnTokenRequestAsync(
            seed.RoomId, seed.UserId, "participant", false, default);
        var room = (await new LiveKitRoomRepository(seed.Db).GetRoomByInviteCodeAsync(seed.InviteCode, default))!;
        var student = new RoomCaller(room, seat, false);
        var host = student with { IsHost = true };
        await new RoomStateRepository(seed.Db).UpdateAsync(
            seed.RoomId, s => RoomStateRules.Apply(s, new RoomStateChange(DrawMode: "everyone")), default);
        await board.ApplyAsync(student, [Put("deleted"), Put("cleared")], default);

        await board.ApplyAsync(host, [new BoardOperation("delete", "deleted")], default);
        var afterDelete = await board.ApplyAsync(student, [Put("new"), Put("deleted")], default);
        await board.ClearAsync(seed.RoomId, "board", default);
        var afterClear = await board.ApplyAsync(student, [Put("cleared")], default);

        Assert.Equal(BoardRefusal.Removed, afterDelete.Refusal);
        Assert.Equal(BoardRefusal.Removed, afterClear.Refusal);
        // The refused batch left nothing behind, not even its acceptable part.
        Assert.Empty((await board.ReadSinceAsync(seed.RoomId, 0, default)).Objects);

        var restored = await board.ApplyAsync(host, [Put("cleared")], default);
        Assert.Null(restored.Refusal);
        // The restored object is still the student's, who may change it again.
        Assert.Equal(student.Identity, Assert.Single(restored.Changes!.Objects).Author);
        Assert.Null((await board.ApplyAsync(student, [Put("cleared")], default)).Refusal);
    }

    [Fact]
    public async Task ATrashedAppointmentDoesNotOpenAScheduledRoom()
    {
        if (seed.Db is null) return;
        var circles = new CircleRoomRepository(seed.Db);
        await circles.SaveSettingsAsync(seed.CircleId, new CircleRoomSettings("scheduled", false), seed.UserId, default);
        // An appointment running now on the Cairo clock.
        await ExecuteAsync($"""
            INSERT INTO circle_schedule_slots(id, circle_id, day_of_week, starts_at, duration_minutes, is_active, is_trashed)
            SELECT gen_random_uuid(), '{seed.CircleId}', EXTRACT(DOW FROM n)::smallint, n::time, 60, TRUE, TRUE
            FROM (SELECT now() AT TIME ZONE 'Africa/Cairo' AS n) clock;
            """);

        Assert.False(await circles.MayStartNowAsync(seed.CircleId, default));

        await ExecuteAsync($"UPDATE circle_schedule_slots SET is_trashed = FALSE WHERE circle_id = '{seed.CircleId}';");
        Assert.True(await circles.MayStartNowAsync(seed.CircleId, default));
    }

    [Fact]
    public async Task AChildrenCircleIsNeverOnTheHomePage_ButStillCountsAsLive()
    {
        if (seed.Db is null) return;
        var circles = new CircleRoomRepository(seed.Db);
        await seed.Participants.UpsertParticipantOnTokenRequestAsync(seed.RoomId, seed.UserId, "participant", false, default);
        await seed.Participants.RecordAttendanceEventAsync(seed.RoomId, seed.UserId, "join", default);
        await circles.SaveSettingsAsync(seed.CircleId, new CircleRoomSettings("open", true), seed.UserId, default);
        Assert.Single(await circles.ListLiveAsync(seed.RoomId, default, listedOnly: true));

        await ExecuteAsync($"UPDATE circles SET is_children = TRUE WHERE id = '{seed.CircleId}';");

        Assert.Empty(await circles.ListLiveAsync(seed.RoomId, default, listedOnly: true));
        Assert.Equal(1, await circles.CountConnectedAsync(seed.RoomId, default));
    }

    private async Task ExecuteAsync(string sql)
    {
        await using var cmd = seed.Db!.CreateCommand(sql);
        await cmd.ExecuteNonQueryAsync();
    }
}
