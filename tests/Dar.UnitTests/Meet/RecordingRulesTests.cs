using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Dar.Modules.Meet.LiveKit;
using Dar.Modules.Meet.LiveKit.Recording;
using Xunit;

namespace Dar.UnitTests.Meet;

public sealed class RecordingRulesTests
{
    [Theory]
    [InlineData("none", "none")]
    [InlineData("VOICE", "voice")]
    [InlineData(" voice_screen ", "voice_screen")]
    [InlineData("voice+screen", "voice_screen")]
    public void Modes_are_normalized(string input, string expected) =>
        Assert.Equal(expected, RecordingModes.Normalize(input));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("video")]
    [InlineData("all")]
    public void Unknown_modes_are_refused(string? input) => Assert.Null(RecordingModes.Normalize(input));

    [Theory]
    [InlineData("none", "microphone", false)]
    [InlineData("voice", "microphone", true)]
    [InlineData("voice", "screen_share", false)]
    [InlineData("voice", "screen_share_audio", false)]
    [InlineData("voice_screen", "microphone", true)]
    [InlineData("voice_screen", "screen_share", true)]
    [InlineData("voice_screen", "screen_share_audio", true)]
    [InlineData("voice_screen", "camera", false)]
    [InlineData("voice", "camera", false)]
    public void Mode_covers_only_its_own_sources(string mode, string source, bool expected) =>
        Assert.Equal(expected, RecordingPlanner.Covers(mode, source));

    [Fact]
    public void A_host_needs_no_acknowledgement_but_everyone_else_does()
    {
        Assert.True(RecordingPlanner.ShouldRecord("voice", "microphone", isHost: true, acknowledgedMode: null));
        Assert.False(RecordingPlanner.ShouldRecord("voice", "microphone", isHost: false, acknowledgedMode: null));
        Assert.True(RecordingPlanner.ShouldRecord("voice", "microphone", isHost: false, acknowledgedMode: "voice"));
    }

    [Fact]
    public void An_acknowledgement_for_voice_does_not_cover_a_wider_recording()
    {
        Assert.False(RecordingPlanner.ConsentCovers("voice", "voice_screen"));
        Assert.True(RecordingPlanner.ConsentCovers("voice_screen", "voice"));
        Assert.True(RecordingPlanner.ConsentCovers("voice_screen", "voice_screen"));
    }

    [Fact]
    public void Nothing_is_recorded_without_a_mode_even_with_an_acknowledgement() =>
        Assert.False(RecordingPlanner.ShouldRecord("none", "microphone", true, "voice_screen"));

    [Fact]
    public void Only_administration_and_supervisors_may_configure()
    {
        ClaimsPrincipal With(params string[] permissions) =>
            new(new ClaimsIdentity(permissions.Select(p => new Claim("permission", p)), "test"));
        Assert.True(RecordingPlanner.MayConfigure(With("meet.manage")));
        Assert.True(RecordingPlanner.MayConfigure(With("users.manage")));
        Assert.True(RecordingPlanner.MayConfigure(With("supervisor.circles")));
        Assert.False(RecordingPlanner.MayConfigure(With("attendance.view")));
        Assert.False(RecordingPlanner.MayConfigure(With()));
    }

    [Fact]
    public void Guards_check_capacity_and_idle_closing()
    {
        Assert.True(RecordingGuards.HasRoom(10 * RecordingGuards.BytesPerGb, 5));
        Assert.False(RecordingGuards.HasRoom(4 * RecordingGuards.BytesPerGb, 5));
        Assert.True(RecordingGuards.HasRoom(0, 0));
        Assert.True(RecordingGuards.UnderLimit(11, 12));
        Assert.False(RecordingGuards.UnderLimit(12, 12));

        var now = DateTimeOffset.UtcNow;
        Assert.True(RecordingGuards.ShouldClose(true, true, now, now, 10));
        Assert.False(RecordingGuards.ShouldClose(false, true, now.AddHours(-1), now, 10));
        Assert.False(RecordingGuards.ShouldClose(false, false, now.AddMinutes(-3), now, 10));
        Assert.True(RecordingGuards.ShouldClose(false, false, now.AddMinutes(-11), now, 10));
    }

    [Fact]
    public void Raw_file_paths_cannot_escape_their_directory()
    {
        var path = EgressRequests.RawFilePath("/out/", "dar-abc", "../../etc/passwd", "microphone", "TR_x y");
        Assert.Equal("/out/dar-abc/______etc_passwd-microphone-TR_x_y", path);
        Assert.DoesNotContain("..", path);

        var segPath = EgressRequests.RawFilePath("/out/", "dar-abc", "u1", "microphone", "TR_1", "s2");
        Assert.Equal("/out/dar-abc/u1-microphone-TR_1-s2", segPath);
    }

    [Fact]
    public void Recording_status_and_live_control_rules_cover_pause_resume_stop()
    {
        Assert.Equal("off", RecordingModes.StatusOf("none", false));
        Assert.Equal("off", RecordingModes.StatusOf("none", true));
        Assert.Equal("recording", RecordingModes.StatusOf("voice", false));
        Assert.Equal("paused", RecordingModes.StatusOf("voice", true));
        Assert.Equal("paused", RecordingModes.StatusOf("voice_screen", true));
        Assert.True(RecordingModes.IsActivelyRecording("voice", false));
        Assert.False(RecordingModes.IsActivelyRecording("voice", true));
        Assert.False(RecordingModes.IsActivelyRecording("none", false));
        Assert.True(RecordingPlanner.MayControlLive(isHost: true));
        Assert.False(RecordingPlanner.MayControlLive(isHost: false));
    }

    [Fact]
    public void Track_egress_uses_the_track_api_by_default_and_start_egress_when_asked()
    {
        var legacy = JsonSerializer.Serialize(EgressRequests.ForTrack("track", "room", "TR_1", "audio", "/out/r/f"));
        Assert.Contains("\"trackId\":\"TR_1\"", legacy);
        Assert.Contains("\"filepath\":\"/out/r/f\"", legacy);
        Assert.Equal("StartTrackEgress", EgressRequests.MethodFor("track"));

        var audio = JsonSerializer.Serialize(EgressRequests.ForTrack("start", "room", "TR_1", "audio", "/out/r/f"));
        Assert.Contains("\"preset\":\"PASSTHROUGH\"", audio);
        Assert.Contains("\"routes\":[{\"trackId\":\"TR_1\"}]", audio);
        var video = JsonSerializer.Serialize(EgressRequests.ForTrack("start", "room", "TR_2", "video", "/out/r/g"));
        Assert.Contains("\"videoTrackId\":\"TR_2\"", video);
        Assert.Equal("StartEgress", EgressRequests.MethodFor("start"));
    }

    [Fact]
    public void Recording_token_carries_roomRecord_and_no_admin_grant()
    {
        var tokens = new LiveKitTokenService(new LiveKitOptions("wss://x.test", "k", "secret-secret-secret-secret-secret"));
        var jwt = tokens.MintRecordingToken("dar-room", new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero));
        var payload = JsonDocument.Parse(Convert.FromBase64String(Pad(jwt.Split('.')[1]))).RootElement;
        var video = payload.GetProperty("video");
        Assert.True(video.GetProperty("roomRecord").GetBoolean());
        Assert.False(video.TryGetProperty("roomAdmin", out _));
        Assert.Equal("dar-room", video.GetProperty("room").GetString());
    }

    private static string Pad(string value)
    {
        var v = value.Replace('-', '+').Replace('_', '/');
        return v.PadRight(v.Length + (4 - v.Length % 4) % 4, '=');
    }
}

public sealed class RecordingParsingTests
{
    private const string ParticipantsReply = """
        {"participants":[
          {"sid":"PA_1","identity":"11111111-1111-1111-1111-111111111111","name":"المعلمة","tracks":[
             {"sid":"TR_mic","source":"MICROPHONE"},
             {"sid":"TR_scr","type":"VIDEO","source":"SCREEN_SHARE"},
             {"sid":"TR_cam","type":"VIDEO","source":"CAMERA","muted":true}]},
          {"sid":"PA_2","identity":"22222222-2222-2222-2222-222222222222","tracks":[{"sid":"TR_m2","source":2}]}
        ]}
        """;

    [Fact]
    public void Participant_tracks_are_read_with_names_numbers_and_omitted_defaults()
    {
        var tracks = LiveTrackInfo.ParseParticipants(ParticipantsReply);
        Assert.Equal(4, tracks.Count);
        var mic = tracks[0];
        Assert.Equal(("TR_mic", "microphone", "audio"), (mic.Sid, mic.Source, mic.Kind));
        Assert.Equal("المعلمة", mic.ParticipantName);
        Assert.Equal(("screen_share", "video"), (tracks[1].Source, tracks[1].Kind));
        Assert.True(tracks[2].Muted);
        Assert.Equal("microphone", tracks[3].Source); // numeric enum
        Assert.Equal("22222222-2222-2222-2222-222222222222", tracks[3].Identity);
    }

    [Fact]
    public void A_reply_with_no_participants_has_no_tracks() =>
        Assert.Empty(LiveTrackInfo.ParseParticipants("{}"));

    [Fact]
    public void Egress_ended_webhook_carries_the_file()
    {
        const string body = """
            {"event":"egress_ended","egressInfo":{"egressId":"EG_1","roomName":"dar-abc","status":"EGRESS_COMPLETE",
             "startedAt":"1766000000000000000","endedAt":"1766000060000000000",
             "fileResults":[{"filename":"/out/dar-abc/u-microphone-TR_1.ogg","size":"123456","duration":"59500000000"}]}}
            """;
        var webhook = LiveKitWebhookEvent.Parse(body)!;
        Assert.Equal("egress_ended", webhook.Event);
        Assert.Equal("dar-abc", webhook.RoomName);
        var info = webhook.Egress!;
        Assert.True(info.IsComplete);
        var file = Assert.Single(info.Files);
        Assert.Equal(("/out/dar-abc/u-microphone-TR_1.ogg", 123456L, 59500L), (file.Path, file.SizeBytes, file.DurationMs));
        Assert.Equal(60, (info.EndedAt!.Value - info.StartedAt!.Value).TotalSeconds);
    }

    [Fact]
    public void Track_published_webhook_names_the_room_person_and_track()
    {
        const string body = """
            {"event":"track_published","room":{"name":"dar-abc"},"participant":{"identity":"p1","name":"Aya"},
             "track":{"sid":"TR_9","source":"SCREEN_SHARE","type":"VIDEO"}}
            """;
        var webhook = LiveKitWebhookEvent.Parse(body)!;
        Assert.Equal("dar-abc", webhook.RoomName);
        Assert.Equal(("TR_9", "p1", "screen_share", "video"), (webhook.Track!.Sid, webhook.Track.Identity, webhook.Track.Source, webhook.Track.Kind));
    }

    [Theory]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("{}")]
    public void Garbage_is_not_an_event(string body) => Assert.Null(LiveKitWebhookEvent.Parse(body));

    [Fact]
    public void A_missing_egress_status_is_the_protobuf_default_and_counts_as_starting()
    {
        var info = EgressInfo.ParseList("""{"items":[{"egressId":"EG_2","roomName":"r"}]}""").Single();
        Assert.True(info.IsActive);
    }
}

public sealed class RecordingWebhookVerifierTests
{
    private const string Key = "APIkey";
    private const string Secret = "a-secret-that-is-long-enough-for-hs256-000";
    private static readonly DateTimeOffset Now = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_correctly_signed_webhook_is_accepted()
    {
        var body = Encoding.UTF8.GetBytes("""{"event":"room_started"}""");
        Assert.True(LiveKitWebhookVerifier.Verify(Sign(body), body, Key, Secret, Now));
        Assert.True(LiveKitWebhookVerifier.Verify("Bearer " + Sign(body), body, Key, Secret, Now));
    }

    [Fact]
    public void A_changed_body_is_refused()
    {
        var body = Encoding.UTF8.GetBytes("""{"event":"room_started"}""");
        var other = Encoding.UTF8.GetBytes("""{"event":"track_published"}""");
        Assert.False(LiveKitWebhookVerifier.Verify(Sign(body), other, Key, Secret, Now));
    }

    [Fact]
    public void A_wrong_secret_wrong_key_or_expired_token_is_refused()
    {
        var body = Encoding.UTF8.GetBytes("{}");
        Assert.False(LiveKitWebhookVerifier.Verify(Sign(body), body, Key, "another-secret-another-secret-0000", Now));
        Assert.False(LiveKitWebhookVerifier.Verify(Sign(body), body, "OtherKey", Secret, Now));
        Assert.False(LiveKitWebhookVerifier.Verify(Sign(body, expires: Now.AddMinutes(-1)), body, Key, Secret, Now));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("abc")]
    [InlineData("a.b.c")]
    public void Malformed_authorization_is_refused(string? header) =>
        Assert.False(LiveKitWebhookVerifier.Verify(header, [], Key, Secret, Now));

    [Fact]
    public void An_unsigned_alg_none_token_is_refused()
    {
        var body = Encoding.UTF8.GetBytes("{}");
        var header = B64(Encoding.UTF8.GetBytes("""{"alg":"none","typ":"JWT"}"""));
        var claims = B64(Encoding.UTF8.GetBytes($$"""{"iss":"{{Key}}","sha256":"{{Convert.ToBase64String(SHA256.HashData(body))}}"}"""));
        Assert.False(LiveKitWebhookVerifier.Verify($"{header}.{claims}.", body, Key, Secret, Now));
    }

    private static string Sign(byte[] body, DateTimeOffset? expires = null)
    {
        var header = B64(Encoding.UTF8.GetBytes("""{"alg":"HS256","typ":"JWT"}"""));
        var claims = B64(JsonSerializer.SerializeToUtf8Bytes(new
        {
            iss = Key,
            exp = (expires ?? Now.AddMinutes(5)).ToUnixTimeSeconds(),
            sha256 = Convert.ToBase64String(SHA256.HashData(body)),
        }));
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(Secret));
        return $"{header}.{claims}.{B64(hmac.ComputeHash(Encoding.UTF8.GetBytes($"{header}.{claims}")))}";
    }

    private static string B64(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
