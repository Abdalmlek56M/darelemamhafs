using Npgsql;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>The live side of recording: a room's mode, who acknowledged it, and the tracks being written.</summary>
public sealed class RecordingRepository(NpgsqlDataSource db)
{
    public async Task<(string Mode, bool Paused)> GetRoomRecordingAsync(Guid roomId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("SELECT recording_mode, recording_paused FROM livekit_rooms WHERE id = @id;");
        cmd.Parameters.AddWithValue("id", roomId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return (RecordingModes.None, false);
        var mode = reader.IsDBNull(0) ? RecordingModes.None : reader.GetString(0);
        var paused = !reader.IsDBNull(1) && reader.GetBoolean(1) && RecordingModes.Records(mode);
        return (mode, paused);
    }

    public async Task<string> GetRoomModeAsync(Guid roomId, CancellationToken ct) =>
        (await GetRoomRecordingAsync(roomId, ct)).Mode;

    public async Task SetRoomRecordingAsync(Guid roomId, string mode, bool paused, CancellationToken ct)
    {
        var effectivePaused = RecordingModes.Records(mode) && paused;
        await using var cmd = db.CreateCommand(
            "UPDATE livekit_rooms SET recording_mode = @mode, recording_paused = @paused WHERE id = @id;");
        cmd.Parameters.AddWithValue("id", roomId);
        cmd.Parameters.AddWithValue("mode", mode);
        cmd.Parameters.AddWithValue("paused", effectivePaused);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public Task SetRoomModeAsync(Guid roomId, string mode, CancellationToken ct) =>
        SetRoomRecordingAsync(roomId, mode, paused: false, ct);

    public async Task<string> GetCircleModeAsync(Guid circleId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("SELECT recording_mode FROM livekit_circle_settings WHERE circle_id = @id;");
        cmd.Parameters.AddWithValue("id", circleId);
        return await cmd.ExecuteScalarAsync(ct) as string ?? string.Empty;
    }

    public async Task SetCircleModeAsync(Guid circleId, string mode, Guid by, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            INSERT INTO livekit_circle_settings(circle_id, recording_mode, updated_by)
            VALUES (@cid, @mode, @by)
            ON CONFLICT (circle_id) DO UPDATE
            SET recording_mode = EXCLUDED.recording_mode, updated_by = EXCLUDED.updated_by, updated_at = now();
            """);
        cmd.Parameters.AddWithValue("cid", circleId);
        cmd.Parameters.AddWithValue("mode", mode);
        cmd.Parameters.AddWithValue("by", by);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task SaveConsentAsync(Guid roomId, Guid identity, string mode, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            INSERT INTO livekit_recording_consents(room_id, identity, mode) VALUES (@rid, @identity, @mode)
            ON CONFLICT (room_id, identity) DO UPDATE
            SET mode = CASE WHEN @mode = 'voice_screen' THEN 'voice_screen' ELSE livekit_recording_consents.mode END,
                acknowledged_at = now();
            """);
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("identity", identity);
        cmd.Parameters.AddWithValue("mode", mode);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    /// <summary>The widest recording each person in the room acknowledged, by LiveKit identity.</summary>
    public async Task<Dictionary<string, string>> GetConsentsAsync(Guid roomId, CancellationToken ct)
    {
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        await using var cmd = db.CreateCommand("SELECT identity, mode FROM livekit_recording_consents WHERE room_id = @rid;");
        cmd.Parameters.AddWithValue("rid", roomId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) map[reader.GetGuid(0).ToString()] = reader.GetString(1);
        return map;
    }

    /// <summary>
    /// The recording being written for this room, created on its first track. The room's widest mode
    /// so far is kept, so a recording that went from voice to voice+screen is merged as such.
    /// </summary>
    public async Task<RecordingRow> GetOrCreateAsync(LiveKitRoomRecord room, string mode, CancellationToken ct)
    {
        if (await FindActiveAsync(room.Id, ct) is { } active)
        {
            if (mode == RecordingModes.VoiceScreen && active.Mode != mode) await WidenAsync(active.Id, mode, ct);
            return active with { Mode = RecordingModes.Rank(mode) > RecordingModes.Rank(active.Mode) ? mode : active.Mode };
        }

        await using var cmd = db.CreateCommand($"""
            WITH ins AS (
                INSERT INTO livekit_recordings(room_id, room_name, circle_id, session_id, title, mode)
                VALUES (@rid, @name, @cid, @sid, @title, @mode)
                RETURNING *)
            SELECT {RecordingSql.RecordingColumns} FROM ins r;
            """);
        cmd.Parameters.AddWithValue("rid", room.Id);
        cmd.Parameters.AddWithValue("name", room.RoomName);
        cmd.Parameters.AddWithValue("cid", room.CircleId);
        cmd.Parameters.AddWithValue("sid", (object?)room.SessionId ?? DBNull.Value);
        cmd.Parameters.AddWithValue("title", room.Title);
        cmd.Parameters.AddWithValue("mode", mode);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        return RecordingSql.ReadRecording(reader);
    }

    private async Task WidenAsync(Guid recordingId, string mode, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("UPDATE livekit_recordings SET mode = @mode, updated_at = now() WHERE id = @id;");
        cmd.Parameters.AddWithValue("id", recordingId);
        cmd.Parameters.AddWithValue("mode", mode);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<RecordingRow?> FindActiveAsync(Guid roomId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand($"""
            SELECT {RecordingSql.RecordingColumns} FROM livekit_recordings r
            WHERE r.room_id = @rid AND r.status = 'recording';
            """);
        cmd.Parameters.AddWithValue("rid", roomId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? RecordingSql.ReadRecording(reader) : null;
    }

    public async Task<LiveKitRoomRecord?> GetRoomAsync(Guid roomId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(LiveKitRoomSql.RoomSelect + " WHERE r.id = @id;");
        cmd.Parameters.AddWithValue("id", roomId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? LiveKitRoomSql.ReadRoom(reader) : null;
    }

    public async Task<Guid?> FindRoomIdByNameAsync(string roomName, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("SELECT id FROM livekit_rooms WHERE room_name = @name;");
        cmd.Parameters.AddWithValue("name", roomName);
        return await cmd.ExecuteScalarAsync(ct) as Guid?;
    }

    /// <summary>Where a track's egress is recorded, whichever recording it belongs to.</summary>
    public async Task<Guid?> FindRoomIdByEgressAsync(string egressId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            SELECT rec.room_id FROM livekit_recording_tracks t
            JOIN livekit_recordings rec ON rec.id = t.recording_id
            WHERE t.egress_id = @egress;
            """);
        cmd.Parameters.AddWithValue("egress", egressId);
        return await cmd.ExecuteScalarAsync(ct) as Guid?;
    }

    public async Task<IReadOnlyList<RecordingTrackRow>> ListTracksAsync(Guid recordingId, CancellationToken ct)
    {
        var rows = new List<RecordingTrackRow>();
        await using var cmd = db.CreateCommand($"""
            SELECT {RecordingSql.TrackColumns} FROM livekit_recording_tracks t
            WHERE t.recording_id = @id ORDER BY t.created_at;
            """);
        cmd.Parameters.AddWithValue("id", recordingId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) rows.Add(RecordingSql.ReadTrack(reader));
        return rows;
    }

    /// <summary>Adds a track segment as "starting"; returns its id, or null when an open segment already exists for this track.</summary>
    public async Task<Guid?> TryAddTrackSegmentAsync(Guid recordingId, LiveTrackInfo track, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            INSERT INTO livekit_recording_tracks(recording_id, track_sid, participant_identity, participant_name, source, kind)
            VALUES (@rid, @sid, @identity, @name, @source, @kind)
            ON CONFLICT (track_sid) WHERE status IN ('starting', 'active') DO NOTHING
            RETURNING id;
            """);
        cmd.Parameters.AddWithValue("rid", recordingId);
        cmd.Parameters.AddWithValue("sid", track.Sid);
        cmd.Parameters.AddWithValue("identity", track.Identity);
        cmd.Parameters.AddWithValue("name", track.ParticipantName);
        cmd.Parameters.AddWithValue("source", track.Source);
        cmd.Parameters.AddWithValue("kind", track.Kind);
        return await cmd.ExecuteScalarAsync(ct) as Guid?;
    }

    public async Task<bool> TryAddTrackAsync(Guid recordingId, LiveTrackInfo track, CancellationToken ct) =>
        await TryAddTrackSegmentAsync(recordingId, track, ct) is not null;

    public async Task MarkTrackActiveByIdAsync(Guid trackRowId, string egressId, DateTimeOffset? startedAt, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recording_tracks
            SET status = 'active', egress_id = @egress, attempts = attempts + 1,
                started_at = COALESCE(@started, started_at, now()), error = NULL, updated_at = now()
            WHERE id = @id AND status IN ('starting', 'failed');
            """);
        cmd.Parameters.AddWithValue("id", trackRowId);
        cmd.Parameters.AddWithValue("egress", egressId);
        cmd.Parameters.AddWithValue("started", (object?)startedAt ?? DBNull.Value);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task MarkTrackFailedByIdAsync(Guid trackRowId, string error, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recording_tracks
            SET status = 'failed', attempts = attempts + 1, error = @error, updated_at = now()
            WHERE id = @id AND status IN ('starting', 'failed');
            """);
        cmd.Parameters.AddWithValue("id", trackRowId);
        cmd.Parameters.AddWithValue("error", error.Length > 300 ? error[..300] : error);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Applies what Egress reported (webhook or list) to the track it belongs to.</summary>
    public async Task ApplyEgressAsync(EgressInfo info, CancellationToken ct)
    {
        if (info.EgressId.Length == 0) return;
        var status = info.IsComplete ? "complete" : info.IsFailed ? "failed" : "active";
        var file = info.Files.FirstOrDefault();
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recording_tracks
            SET status = CASE WHEN status = 'stopped' AND @status = 'active' THEN status ELSE @status END,
                file_path = COALESCE(@path, file_path), size_bytes = COALESCE(@size, size_bytes),
                duration_ms = COALESCE(@duration, duration_ms),
                started_at = COALESCE(@started, started_at), ended_at = COALESCE(@ended, ended_at),
                error = CASE WHEN @status = 'failed' THEN NULLIF(@error, '') ELSE error END, updated_at = now()
            WHERE egress_id = @egress;
            """);
        cmd.Parameters.AddWithValue("egress", info.EgressId);
        cmd.Parameters.AddWithValue("status", status);
        cmd.Parameters.AddWithValue("path", file is null || file.Path.Length == 0 ? DBNull.Value : file.Path);
        cmd.Parameters.AddWithValue("size", file is null ? DBNull.Value : file.SizeBytes);
        cmd.Parameters.AddWithValue("duration", file is null ? DBNull.Value : file.DurationMs);
        cmd.Parameters.AddWithValue("started", (object?)(file?.StartedAt ?? info.StartedAt) ?? DBNull.Value);
        cmd.Parameters.AddWithValue("ended", (object?)(file?.EndedAt ?? info.EndedAt) ?? DBNull.Value);
        cmd.Parameters.AddWithValue("error", info.Error);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task MarkTrackStoppedAsync(string egressId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recording_tracks SET status = 'stopped', updated_at = now()
            WHERE egress_id = @egress AND status = 'active';
            """);
        cmd.Parameters.AddWithValue("egress", egressId);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task MarkEgressMissingAsync(string egressId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recording_tracks
            SET status = 'failed', error = 'مهمة التسجيل لم تعد موجودة في خادم الوسائط.', updated_at = now()
            WHERE egress_id = @egress AND status = 'active' AND updated_at < now() - interval '60 seconds';
            """);
        cmd.Parameters.AddWithValue("egress", egressId);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    /// <summary>The recordings whose meeting is still open or whose files may still be written.</summary>
    public async Task<IReadOnlyList<Guid>> ListRoomsToWatchAsync(CancellationToken ct)
    {
        var ids = new List<Guid>();
        await using var cmd = db.CreateCommand("""
            SELECT r.id FROM livekit_rooms r
            WHERE (r.status = 'open' AND r.recording_mode <> 'none')
               OR EXISTS (SELECT 1 FROM livekit_recordings rec
                          WHERE rec.room_id = r.id AND rec.status = 'recording');
            """);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) ids.Add(reader.GetGuid(0));
        return ids;
    }

    /// <summary>
    /// Closes the recording once the meeting ended (or went quiet) and no track is still being written; the merge
    /// worker picks it up from "stopped". Nothing to merge ends as "failed" with a reason.
    /// </summary>
    public async Task<bool> FinishIfDoneAsync(Guid recordingId, bool close, int retentionDays, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recordings rec
            SET status = CASE WHEN EXISTS (SELECT 1 FROM livekit_recording_tracks t
                                           WHERE t.recording_id = rec.id AND t.status = 'complete')
                              THEN 'stopped' ELSE 'failed' END,
                error = CASE WHEN EXISTS (SELECT 1 FROM livekit_recording_tracks t
                                          WHERE t.recording_id = rec.id AND t.status = 'complete')
                             THEN NULL ELSE 'لم يُحفظ أي مسار صوتي لهذه الحصة.' END,
                ended_at = COALESCE((SELECT max(t.ended_at) FROM livekit_recording_tracks t WHERE t.recording_id = rec.id), now()),
                duration_seconds = GREATEST(0, EXTRACT(EPOCH FROM (
                    COALESCE((SELECT max(t.ended_at) FROM livekit_recording_tracks t WHERE t.recording_id = rec.id), now())
                    - rec.started_at))::int),
                retention_until = CASE WHEN @days > 0 THEN now() + make_interval(days => @days) ELSE NULL END,
                updated_at = now()
            WHERE rec.id = @id AND rec.status = 'recording' AND @close
              AND NOT EXISTS (SELECT 1 FROM livekit_recording_tracks t
                              WHERE t.recording_id = rec.id
                                AND (t.status IN ('starting', 'active')
                                     OR (t.status = 'stopped' AND t.updated_at > now() - interval '2 minutes')));
            """);
        cmd.Parameters.AddWithValue("id", recordingId);
        cmd.Parameters.AddWithValue("close", close);
        cmd.Parameters.AddWithValue("days", retentionDays);
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }
}
