using System.Net;
using System.Text;
using Dar.Modules.Meet.Application;
using Dar.Modules.Meet.LiveKit;
using Dar.Modules.Meet.LiveKit.Recording;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Dar.IntegrationTests.Meet;

/// <summary>
/// The recording coordinator, the merge queue and retention against the real schema, with a
/// stand-in for LiveKit (RoomService + Egress). Requires DAR_TEST_DATABASE (a disposable database).
/// </summary>
public sealed class RecordingFlowTests : IAsyncLifetime
{
    private readonly LiveKitRoomSeed seed = new();
    private readonly Guid studentId = Guid.NewGuid();
    private readonly LiveKitStub livekit = new();

    public async Task InitializeAsync()
    {
        await seed.CreateAsync();
        if (seed.Db is null) return;
        await using var cmd = seed.Db.CreateCommand($"""
            INSERT INTO app_users(id, username, display_name, password_hash)
            VALUES ('{studentId}', 'zz_stu_{seed.InviteCode}', 'ZZ-STUDENT', 'x');
            """);
        await cmd.ExecuteNonQueryAsync();
        await seed.Participants.UpsertParticipantOnTokenRequestAsync(seed.RoomId, seed.UserId, "host", false, default);
        await seed.Participants.UpsertParticipantOnTokenRequestAsync(seed.RoomId, studentId, "participant", false, default);
        livekit.RoomName = seed.RoomName;
        livekit.EgressPrefix = $"EG_{seed.InviteCode}_";
    }

    public Task DisposeAsync() => seed.DisposeAsync();

    [Fact]
    public async Task ModeNone_StartsNothing()
    {
        if (seed.Db is null) return;
        livekit.Participants = Both();
        await (Build()).ReconcileAsync(seed.RoomId, default);
        Assert.Empty(livekit.Starts);
    }

    [Fact]
    public async Task Voice_RecordsTheHostAtOnce_AndAStudentOnlyAfterTheyAcknowledge()
    {
        if (seed.Db is null) return;
        var repo = new RecordingRepository(seed.Db);
        await repo.SetRoomModeAsync(seed.RoomId, "voice", default);
        livekit.Participants = Both();
        var coordinator = Build();

        await coordinator.ReconcileAsync(seed.RoomId, default);
        var first = Assert.Single(livekit.Starts);
        Assert.Contains(S("host_mic"), first);
        Assert.DoesNotContain(S("stu_mic"), livekit.Starts.Single());

        await coordinator.ReconcileAsync(seed.RoomId, default);
        Assert.Single(livekit.Starts); // nothing is started twice

        await repo.SaveConsentAsync(seed.RoomId, studentId, "voice", default);
        await coordinator.ReconcileAsync(seed.RoomId, default);
        Assert.Equal(2, livekit.Starts.Count);
        Assert.Contains(livekit.Starts, call => call.Contains(S("stu_mic")));
    }

    [Fact]
    public async Task Voice_NeverRecordsScreensOrCameras_VoiceScreenRecordsTheScreen()
    {
        if (seed.Db is null) return;
        var repo = new RecordingRepository(seed.Db);
        await repo.SetRoomModeAsync(seed.RoomId, "voice", default);
        livekit.Participants = HostWithScreenAndCamera();
        var coordinator = Build();

        await coordinator.ReconcileAsync(seed.RoomId, default);
        Assert.Single(livekit.Starts);
        Assert.DoesNotContain(livekit.Starts, call => call.Contains(S("host_scr")) || call.Contains(S("host_cam")));

        await repo.SetRoomModeAsync(seed.RoomId, "voice_screen", default);
        await coordinator.ReconcileAsync(seed.RoomId, default);
        Assert.Contains(livekit.Starts, call => call.Contains(S("host_scr")));
        Assert.DoesNotContain(livekit.Starts, call => call.Contains(S("host_cam")));
    }

    [Fact]
    public async Task LoweringTheModeToNone_StopsTheActiveTracks()
    {
        if (seed.Db is null) return;
        var repo = new RecordingRepository(seed.Db);
        await repo.SetRoomModeAsync(seed.RoomId, "voice", default);
        livekit.Participants = Both();
        var coordinator = Build();
        await coordinator.ReconcileAsync(seed.RoomId, default);

        await repo.SetRoomModeAsync(seed.RoomId, "none", default);
        await coordinator.ReconcileAsync(seed.RoomId, default);

        Assert.Contains(livekit.Stops, stop => stop.Contains(Eg(1)));
        var tracks = await repo.ListTracksAsync((await repo.FindActiveAsync(seed.RoomId, default))!.Id, default);
        Assert.Equal("stopped", tracks.Single().Status);
    }

    [Fact]
    public async Task AFailedStart_IsRetriedUpToTheLimit_ThenLeftFailed()
    {
        if (seed.Db is null) return;
        var repo = new RecordingRepository(seed.Db);
        await repo.SetRoomModeAsync(seed.RoomId, "voice", default);
        livekit.Participants = Both();
        livekit.FailStarts = true;
        var coordinator = Build();

        for (var i = 0; i < 6; i++) await coordinator.ReconcileAsync(seed.RoomId, default);

        Assert.Equal(3, livekit.Starts.Count); // MaxStartAttempts
        var track = Assert.Single(await repo.ListTracksAsync((await repo.FindActiveAsync(seed.RoomId, default))!.Id, default));
        Assert.Equal("failed", track.Status);
    }

    [Fact]
    public async Task EndedMeeting_ClosesTheRecording_AndTheMergeQueueTakesItThroughReadyRetentionAndDelete()
    {
        if (seed.Db is null) return;
        var repo = new RecordingRepository(seed.Db);
        await repo.SetRoomModeAsync(seed.RoomId, "voice", default);
        livekit.Participants = Both();
        var coordinator = Build(retentionDays: 30);
        await coordinator.ReconcileAsync(seed.RoomId, default);
        var recording = (await repo.FindActiveAsync(seed.RoomId, default))!;

        // Egress reports the host's file; the meeting ends; the meeting is closed by the next pass.
        await repo.ApplyEgressAsync(new EgressInfo(Eg(1), seed.RoomName, "EGRESS_COMPLETE", "",
            DateTimeOffset.UtcNow.AddMinutes(-30), DateTimeOffset.UtcNow,
            [new EgressFile($"/out/r/host-microphone-{S("host_mic")}.ogg", 5_000_000, 1_800_000, null, null)]), default);
        await seed.EndAsync();
        await coordinator.ReconcileAsync(seed.RoomId, default);

        var worker = new RecordingWorkerRepository(seed.Db);
        var job = await worker.ClaimMergeAsync(3, default);
        Assert.NotNull(job);
        Assert.Equal(recording.Id, job!.Recording.Id);
        Assert.Equal($"/out/r/host-microphone-{S("host_mic")}.ogg", Assert.Single(job.Tracks).FilePath);
        Assert.Null(await worker.ClaimMergeAsync(3, default)); // taken: not handed out twice

        await worker.FailMergeAsync(recording.Id, "ffmpeg exited 1", 3, default);
        Assert.Equal(recording.Id, (await worker.ClaimMergeAsync(3, default))!.Recording.Id); // retried

        Assert.True(await worker.CompleteMergeAsync(recording.Id,
            [new MergedFile("audio", "الصوت", "/var/lib/dar-recordings/final/r/audio.m4a", 900_000, 1800, "abc")], default));

        var files = new RecordingFilesRepository(seed.Db);
        var all = new MeetAccessScope(Dar.Common.Permissions.AccessScope.AllScope);
        var detail = await files.GetAsync(recording.Id, all, default);
        Assert.Equal("ready", detail!.Recording.Status);
        Assert.NotNull(detail.Recording.RetentionUntil);
        Assert.Single(detail.Files);

        var offload = await worker.ListToOffloadAsync(0, default);
        var fileId = detail.Files[0].Id;
        Assert.Contains(offload, item => item.FileId == fileId);
        Assert.True(await worker.MarkOffloadedAsync(fileId, "remote:dar/r/audio.m4a", localRemoved: true, default));
        Assert.DoesNotContain(await worker.ListToOffloadAsync(0, default), item => item.FileId == fileId);

        Assert.True(await files.RequestDeleteAsync(recording.Id, all, seed.UserId, "طلب المالك", default));
        var purge = Assert.Single(await worker.ListPurgeJobsAsync(default), j => j.RecordingId == recording.Id);
        Assert.Contains("remote:dar/r/audio.m4a", purge.ExternalUris);
        Assert.Contains($"/out/r/host-microphone-{S("host_mic")}.ogg", purge.Paths);
        Assert.True(await worker.ConfirmPurgedAsync(recording.Id, default));
        Assert.Null(await files.GetAsync(recording.Id, all, default));
    }

    [Fact]
    public async Task ARecordingWithNoFinishedTrack_EndsFailedAndIsNeverMerged()
    {
        if (seed.Db is null) return;
        var repo = new RecordingRepository(seed.Db);
        await repo.SetRoomModeAsync(seed.RoomId, "voice", default);
        livekit.Participants = Both();
        var coordinator = Build();
        await coordinator.ReconcileAsync(seed.RoomId, default);
        await repo.ApplyEgressAsync(new EgressInfo(Eg(1), seed.RoomName, "EGRESS_FAILED", "boom", null, null, []), default);
        await seed.EndAsync();
        await coordinator.ReconcileAsync(seed.RoomId, default);

        await using var cmd = seed.Db.CreateCommand("SELECT status FROM livekit_recordings WHERE room_id = @r;");
        cmd.Parameters.AddWithValue("r", seed.RoomId);
        Assert.Equal("failed", await cmd.ExecuteScalarAsync());
    }

    [Fact]
    public async Task OutOfScopeStaffCannotSeeARecording()
    {
        if (seed.Db is null) return;
        var repo = new RecordingRepository(seed.Db);
        await repo.SetRoomModeAsync(seed.RoomId, "voice", default);
        livekit.Participants = Both();
        await Build().ReconcileAsync(seed.RoomId, default);
        var recording = (await repo.FindActiveAsync(seed.RoomId, default))!;

        var files = new RecordingFilesRepository(seed.Db);
        var elsewhere = new MeetAccessScope(new Dar.Common.Permissions.AccessScope(false, [Guid.NewGuid()], []));
        Assert.Null(await files.GetAsync(recording.Id, elsewhere, default));
        Assert.DoesNotContain(await files.ListAsync(elsewhere, null, 100, default), item => item.Recording.Id == recording.Id);
        Assert.False(await files.RequestDeleteAsync(recording.Id, elsewhere, seed.UserId, "x", default));
    }

    [Fact]
    public async Task ExpiredRecordings_AreQueuedForPurge()
    {
        if (seed.Db is null) return;
        var repo = new RecordingRepository(seed.Db);
        await repo.SetRoomModeAsync(seed.RoomId, "voice", default);
        livekit.Participants = Both();
        await Build().ReconcileAsync(seed.RoomId, default);
        var id = (await repo.FindActiveAsync(seed.RoomId, default))!.Id;
        await using (var cmd = seed.Db.CreateCommand(
            "UPDATE livekit_recordings SET status='ready', retention_until = now() - interval '1 day' WHERE id = @id;"))
        {
            cmd.Parameters.AddWithValue("id", id);
            await cmd.ExecuteNonQueryAsync();
        }

        Assert.True(await new RecordingFilesRepository(seed.Db).ExpireDueAsync(default) >= 1);
        Assert.Contains(await new RecordingWorkerRepository(seed.Db).ListPurgeJobsAsync(default), job => job.RecordingId == id && job.Reason == "retention");
    }

    /// <summary>Track ids are unique across the shared test database.</summary>
    private string Eg(int n) => $"EG_{seed.InviteCode}_{n}";

    private string S(string name) => $"TR_{seed.InviteCode}_{name}";

    private RecordingCoordinator Build(int retentionDays = 0)
    {
        var settings = new RecordingOptions { Enabled = true, MinFreeDiskGb = 0, RetentionDays = retentionDays };
        var options = Options.Create(settings);
        var live = new LiveKitOptions("https://lk.example.test", "devkey", "devsecret-at-least-32-characters-long");
        var tokens = new LiveKitTokenService(live);
        var server = new LiveKitServerClient(livekit, live, tokens, NullLogger<LiveKitServerClient>.Instance);
        var egress = new LiveKitEgressClient(livekit, live, tokens, options, NullLogger<LiveKitEgressClient>.Instance);
        return new RecordingCoordinator(
            new RecordingRepository(seed.Db!), seed.Participants, server, egress, options, NullLogger<RecordingCoordinator>.Instance);
    }

    private string Both() => $$"""
        {"participants":[
         {"identity":"{{seed.UserId}}","name":"host","tracks":[{"sid":"{{S("host_mic")}}","source":"MICROPHONE"}]},
         {"identity":"{{studentId}}","name":"student","tracks":[{"sid":"{{S("stu_mic")}}","source":"MICROPHONE"}]}]}
        """;

    private string HostWithScreenAndCamera() => $$"""
        {"participants":[{"identity":"{{seed.UserId}}","name":"host","tracks":[
          {"sid":"{{S("host_mic")}}","source":"MICROPHONE"},
          {"sid":"{{S("host_scr")}}","type":"VIDEO","source":"SCREEN_SHARE"},
          {"sid":"{{S("host_cam")}}","type":"VIDEO","source":"CAMERA"}]}]}
        """;

    /// <summary>LiveKit's RoomService and Egress as the coordinator sees them, for this test's room only.</summary>
    private sealed class LiveKitStub : HttpMessageHandler, IHttpClientFactory
    {
        private int egressCounter;
        public string RoomName { get; set; } = "";
        public string Participants { get; set; } = "{}";
        public string EgressPrefix { get; set; } = "EG_";
        public bool FailStarts { get; set; }
        public List<string> Starts { get; } = [];
        public List<string> Stops { get; } = [];

        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var method = request.RequestUri!.Segments[^1];
            var body = await request.Content!.ReadAsStringAsync(ct);
            if (!body.Contains(RoomName, StringComparison.Ordinal) && !body.Contains("egressId", StringComparison.Ordinal)) return Reply("{}");
            switch (method)
            {
                case "ListParticipants": return Reply(Participants);
                case "StartTrackEgress" or "StartEgress":
                    Starts.Add(body);
                    if (FailStarts) return new HttpResponseMessage(HttpStatusCode.InternalServerError);
                    return Reply($$"""{"egressId":"{{EgressPrefix}}{{++egressCounter}}","roomName":"{{RoomName}}","status":"EGRESS_STARTING"}""");
                case "StopEgress":
                    Stops.Add(body);
                    return Reply("""{"status":"EGRESS_ENDING"}""");
                case "ListEgress":
                    var items = string.Join(",", Enumerable.Range(1, egressCounter).Select(n =>
                        $$"""{"egressId":"{{EgressPrefix}}{{n}}","roomName":"{{RoomName}}","status":"EGRESS_ACTIVE"}"""));
                    return Reply($$"""{"items":[{{items}}]}""");
                default: return Reply("{}");
            }
        }

        private static HttpResponseMessage Reply(string json) =>
            new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
    }
}
