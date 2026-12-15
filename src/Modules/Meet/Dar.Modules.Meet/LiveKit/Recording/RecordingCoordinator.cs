using System.Collections.Concurrent;
using Microsoft.Extensions.Options;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>
/// Makes what is written to disk match what the room's mode and the people's acknowledgements
/// allow. It is safe to call as often as needed: a webhook calls it at once for speed, and a
/// sweep every few seconds covers anything a webhook missed, so a lost event costs seconds, not a class.
/// </summary>
public sealed class RecordingCoordinator(
    RecordingRepository repo,
    LiveKitParticipantRepository seats,
    LiveKitServerClient server,
    LiveKitEgressClient egress,
    IOptions<RecordingOptions> options,
    ILogger<RecordingCoordinator> logger)
{
    /// <summary>How long a room with nothing recordable published stays one recording before it is closed.</summary>
    public const int IdleCloseMinutes = 10;

    private static readonly ConcurrentDictionary<Guid, SemaphoreSlim> Locks = new();

    public async Task ReconcileByNameAsync(string roomName, CancellationToken ct)
    {
        if (await repo.FindRoomIdByNameAsync(roomName, ct) is { } roomId) await ReconcileAsync(roomId, ct);
    }

    public async Task ReconcileAsync(Guid roomId, CancellationToken ct)
    {
        var config = options.Value;
        if (!config.Enabled) return;
        var gate = Locks.GetOrAdd(roomId, _ => new SemaphoreSlim(1, 1));
        if (!await gate.WaitAsync(TimeSpan.FromSeconds(5), ct)) return;
        try
        {
            if (await repo.GetRoomAsync(roomId, ct) is { } room) await RunAsync(room, config, ct);
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task RunAsync(LiveKitRoomRecord room, RecordingOptions config, CancellationToken ct)
    {
        var ended = room.Status != "open";
        // Null means LiveKit could not be asked: then nothing is started or stopped on a guess.
        var live = ended ? [] : await ListLiveTracksAsync(room.RoomName, ct);
        var recording = await repo.FindActiveAsync(room.Id, ct);

        if (live is not null && !ended && RecordingModes.IsActivelyRecording(room.RecordingMode, room.RecordingPaused))
            recording = await StartMissingAsync(room, live, recording, config, ct);

        if (recording is null) return;
        if (live is not null) await StopUnwantedAsync(room, live, recording, ct);
        await SyncStatusesAsync(room, recording, ct);

        var tracks = await repo.ListTracksAsync(recording.Id, ct);
        var paused = !ended && RecordingModes.Records(room.RecordingMode) && room.RecordingPaused;
        var explicitStop = !ended && !RecordingModes.Records(room.RecordingMode);
        var anyLive = live is not null && !paused && live.Any(t => RecordingPlanner.Covers(room.RecordingMode, t.Source));
        var lastActivity = tracks.Count == 0 ? recording.StartedAt : tracks.Max(t => t.EndedAt ?? t.StartedAt ?? recording.StartedAt);
        var close = live is not null && !paused
            && (explicitStop || RecordingGuards.ShouldClose(ended, anyLive, lastActivity, DateTimeOffset.UtcNow, IdleCloseMinutes));
        if (close && await repo.FinishIfDoneAsync(recording.Id, true, config.RetentionDays, ct))
            logger.LogInformation("Recording {RecordingId} of room {RoomName} is closed and waits for merging.", recording.Id, room.RoomName);
    }

    private async Task<IReadOnlyList<LiveTrackInfo>?> ListLiveTracksAsync(string roomName, CancellationToken ct)
    {
        var reply = await server.ListParticipantsJsonAsync(roomName, ct);
        if (reply is null) return null;
        try { return LiveTrackInfo.ParseParticipants(reply); }
        catch (System.Text.Json.JsonException) { return null; }
    }

    private async Task<RecordingRow?> StartMissingAsync(
        LiveKitRoomRecord room, IReadOnlyList<LiveTrackInfo> live, RecordingRow? recording,
        RecordingOptions config, CancellationToken ct)
    {
        var wanted = live.Where(t => RecordingPlanner.Covers(room.RecordingMode, t.Source)).ToList();
        if (wanted.Count == 0) return recording;

        var consents = await repo.GetConsentsAsync(room.Id, ct);
        var hosts = (await seats.ListParticipantsAsync(room.Id, ct))
            .Where(seat => seat.Role == "host").Select(seat => seat.UserId.ToString()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var allTracks = recording is null
            ? (IReadOnlyList<RecordingTrackRow>)[]
            : await repo.ListTracksAsync(recording.Id, ct);
        var latestBySid = new Dictionary<string, RecordingTrackRow>(StringComparer.Ordinal);
        var segmentCountBySid = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var row in allTracks)
        {
            latestBySid[row.TrackSid] = row;
            segmentCountBySid[row.TrackSid] = segmentCountBySid.GetValueOrDefault(row.TrackSid) + 1;
        }
        var active = allTracks.Count(t => t.Status is "starting" or "active");

        foreach (var track in wanted)
        {
            consents.TryGetValue(track.Identity, out var acknowledged);
            if (!RecordingPlanner.ShouldRecord(room.RecordingMode, track.Source, hosts.Contains(track.Identity), acknowledged))
                continue;
            latestBySid.TryGetValue(track.Sid, out var latest);
            if (latest is not null && latest.Status is "starting" or "active") continue;
            if (latest is not null && latest.Status == "failed" && !Retryable(latest, config)) continue;
            if (!RecordingGuards.UnderLimit(active, config.MaxActiveTracks)) break;
            if (!RecordingGuards.HasRoom(RecordingGuards.FreeBytes(config.RawRoot), config.MinFreeDiskGb))
            {
                logger.LogError("Recording did not start for room {RoomName}: free disk space is below {Gb} GB.", room.RoomName, config.MinFreeDiskGb);
                break;
            }

            recording ??= await repo.GetOrCreateAsync(room, room.RecordingMode, ct);
            Guid rowId;
            string? segmentSuffix = null;
            if (latest is not null && latest.Status == "failed" && Retryable(latest, config))
            {
                rowId = latest.Id;
                var segNo = segmentCountBySid.GetValueOrDefault(track.Sid);
                if (segNo > 1) segmentSuffix = $"s{segNo}";
            }
            else
            {
                var inserted = await repo.TryAddTrackSegmentAsync(recording.Id, track, ct);
                if (inserted is null) continue;
                rowId = inserted.Value;
                var segNo = segmentCountBySid.GetValueOrDefault(track.Sid) + 1;
                segmentCountBySid[track.Sid] = segNo;
                if (segNo > 1) segmentSuffix = $"s{segNo}";
            }
            if (await StartAsync(room, rowId, track, segmentSuffix, ct)) active++;
        }
        return recording;
    }

    private static bool Retryable(RecordingTrackRow row, RecordingOptions config) =>
        row.Status is "starting" or "failed" && row.Attempts < config.MaxStartAttempts;

    private async Task<bool> StartAsync(
        LiveKitRoomRecord room, Guid trackRowId, LiveTrackInfo track, string? segmentSuffix, CancellationToken ct)
    {
        var info = await egress.StartTrackAsync(room.RoomName, track, ct, segmentSuffix);
        if (info is null || info.EgressId.Length == 0 || info.IsFailed)
        {
            await repo.MarkTrackFailedByIdAsync(trackRowId, info?.Error ?? "رفض خادم الوسائط طلب التسجيل أو لم يرد.", ct);
            return false;
        }
        await repo.MarkTrackActiveByIdAsync(trackRowId, info.EgressId, info.StartedAt, ct);
        return true;
    }

    /// <summary>Stops tracks that are still published but are no longer allowed (paused, mode lowered, nothing acknowledged).</summary>
    private async Task StopUnwantedAsync(
        LiveKitRoomRecord room, IReadOnlyList<LiveTrackInfo> live, RecordingRow recording, CancellationToken ct)
    {
        var tracks = await repo.ListTracksAsync(recording.Id, ct);
        var active = tracks.Where(t => t.Status == "active" && t.EgressId is not null).ToList();
        if (active.Count == 0) return;

        var consents = await repo.GetConsentsAsync(room.Id, ct);
        var hosts = (await seats.ListParticipantsAsync(room.Id, ct))
            .Where(seat => seat.Role == "host").Select(seat => seat.UserId.ToString()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var effectiveMode = room.RecordingPaused ? RecordingModes.None : room.RecordingMode;
        foreach (var row in active)
        {
            if (!live.Any(t => t.Sid == row.TrackSid)) continue; // it ends by itself when the track goes away
            consents.TryGetValue(row.Identity, out var acknowledged);
            if (RecordingPlanner.ShouldRecord(effectiveMode, row.Source, hosts.Contains(row.Identity), acknowledged)) continue;
            if (await egress.StopAsync(room.RoomName, row.EgressId!, ct)) await repo.MarkTrackStoppedAsync(row.EgressId!, ct);
        }
    }

    /// <summary>Asks Egress how its jobs ended, in case their webhooks were lost.</summary>
    private async Task SyncStatusesAsync(LiveKitRoomRecord room, RecordingRow recording, CancellationToken ct)
    {
        var tracks = await repo.ListTracksAsync(recording.Id, ct);
        if (!tracks.Any(t => t.Status is "active" or "stopped")) return;
        if (await egress.ListAsync(room.RoomName, ct) is not { } reported) return;
        foreach (var info in reported.Where(i => tracks.Any(t => t.EgressId == i.EgressId)))
            await repo.ApplyEgressAsync(info, ct);
        // A job Egress no longer knows (it restarted) will never report; do not wait for it forever.
        foreach (var lost in tracks.Where(t => t.Status == "active" && t.EgressId is not null
                                               && reported.All(i => i.EgressId != t.EgressId)))
            await repo.MarkEgressMissingAsync(lost.EgressId!, ct);
    }
}
