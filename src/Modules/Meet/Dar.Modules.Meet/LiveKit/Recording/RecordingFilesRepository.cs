using Dar.Modules.Meet.Application;
using Npgsql;

namespace Dar.Modules.Meet.LiveKit.Recording;

public sealed record RecordingListItem(RecordingRow Recording, string? CircleName, int FileCount, long TotalBytes);

public sealed record RecordingDetail(
    RecordingRow Recording, string? CircleName, IReadOnlyList<RecordingTrackRow> Tracks, IReadOnlyList<RecordingFileRow> Files);

/// <summary>What the staff screens read and change: the list, one recording, its files, deletion and the access log.</summary>
public sealed class RecordingFilesRepository(NpgsqlDataSource db)
{
    public async Task<IReadOnlyList<RecordingListItem>> ListAsync(
        MeetAccessScope scope, Guid? circleId, int limit, CancellationToken ct)
    {
        var rows = new List<RecordingListItem>();
        await using var cmd = db.CreateCommand($"""
            SELECT {RecordingSql.RecordingColumns}, c.name,
                   (SELECT count(*) FROM livekit_recording_files f WHERE f.recording_id = r.id AND f.deleted_at IS NULL)::int,
                   COALESCE((SELECT sum(f.size_bytes) FROM livekit_recording_files f WHERE f.recording_id = r.id AND f.deleted_at IS NULL), 0)::bigint
            FROM livekit_recordings r
            LEFT JOIN circles c ON c.id = r.circle_id
            WHERE r.status <> 'deleted' AND (@all OR r.circle_id = ANY(@circles))
              AND (@circle::uuid IS NULL OR r.circle_id = @circle)
            ORDER BY r.started_at DESC LIMIT @limit;
            """);
        AddScope(cmd, scope);
        cmd.Parameters.AddWithValue("circle", (object?)circleId ?? DBNull.Value);
        cmd.Parameters.AddWithValue("limit", Math.Clamp(limit, 1, 200));
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
            rows.Add(new RecordingListItem(
                RecordingSql.ReadRecording(reader), reader.IsDBNull(13) ? null : reader.GetString(13),
                reader.GetInt32(14), reader.GetInt64(15)));
        return rows;
    }

    public async Task<RecordingDetail?> GetAsync(Guid id, MeetAccessScope scope, CancellationToken ct)
    {
        RecordingRow? recording;
        string? circleName = null;
        await using (var cmd = db.CreateCommand($"""
            SELECT {RecordingSql.RecordingColumns}, c.name FROM livekit_recordings r
            LEFT JOIN circles c ON c.id = r.circle_id
            WHERE r.id = @id AND r.status <> 'deleted' AND (@all OR r.circle_id = ANY(@circles));
            """))
        {
            cmd.Parameters.AddWithValue("id", id);
            AddScope(cmd, scope);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return null;
            recording = RecordingSql.ReadRecording(reader);
            circleName = reader.IsDBNull(13) ? null : reader.GetString(13);
        }

        var tracks = new List<RecordingTrackRow>();
        await using (var cmd = db.CreateCommand($"SELECT {RecordingSql.TrackColumns} FROM livekit_recording_tracks t WHERE t.recording_id = @id ORDER BY t.created_at;"))
        {
            cmd.Parameters.AddWithValue("id", id);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct)) tracks.Add(RecordingSql.ReadTrack(reader));
        }
        return new RecordingDetail(recording, circleName, tracks, await ListFilesAsync(id, ct));
    }

    public async Task<IReadOnlyList<RecordingFileRow>> ListFilesAsync(Guid recordingId, CancellationToken ct)
    {
        var files = new List<RecordingFileRow>();
        await using var cmd = db.CreateCommand($"""
            SELECT {RecordingSql.FileColumns} FROM livekit_recording_files f
            WHERE f.recording_id = @id AND f.deleted_at IS NULL ORDER BY f.kind, f.label;
            """);
        cmd.Parameters.AddWithValue("id", recordingId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) files.Add(RecordingSql.ReadFile(reader));
        return files;
    }

    /// <summary>A file the caller may stream: not deleted, and its recording inside the caller's circles.</summary>
    public async Task<(RecordingFileRow File, Guid RecordingId)?> GetFileAsync(Guid fileId, MeetAccessScope scope, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand($"""
            SELECT {RecordingSql.FileColumns} FROM livekit_recording_files f
            JOIN livekit_recordings r ON r.id = f.recording_id
            WHERE f.id = @id AND f.deleted_at IS NULL AND r.status IN ('ready', 'expired')
              AND (@all OR r.circle_id = ANY(@circles));
            """);
        cmd.Parameters.AddWithValue("id", fileId);
        AddScope(cmd, scope);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        var file = RecordingSql.ReadFile(reader);
        return (file, file.RecordingId);
    }

    public async Task LogAccessAsync(Guid recordingId, Guid? fileId, Guid userId, string action, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            INSERT INTO livekit_recording_access_log(recording_id, file_id, user_id, action)
            VALUES (@rid, @fid, @uid, @action);
            """);
        cmd.Parameters.AddWithValue("rid", recordingId);
        cmd.Parameters.AddWithValue("fid", (object?)fileId ?? DBNull.Value);
        cmd.Parameters.AddWithValue("uid", userId == Guid.Empty ? DBNull.Value : userId);
        cmd.Parameters.AddWithValue("action", action);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    /// <summary>
    /// Hides the recording at once and queues its files for removal by the worker. Only a recording
    /// that is finished (ready, expired or failed) can be deleted, never one still being written.
    /// </summary>
    public async Task<bool> RequestDeleteAsync(Guid id, MeetAccessScope scope, Guid by, string reason, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recordings
            SET status = 'deleted', purge_requested_at = now(), purge_reason = @reason, deleted_by = @by, updated_at = now()
            WHERE id = @id AND status IN ('ready', 'expired', 'failed', 'stopped')
              AND (@all OR circle_id = ANY(@circles));
            """);
        cmd.Parameters.AddWithValue("id", id);
        cmd.Parameters.AddWithValue("reason", reason);
        cmd.Parameters.AddWithValue("by", by == Guid.Empty ? DBNull.Value : by);
        AddScope(cmd, scope);
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }

    /// <summary>Moves recordings past their retention date to "expired" and queues their files for removal.</summary>
    public async Task<int> ExpireDueAsync(CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recordings
            SET status = 'expired', purge_requested_at = now(), purge_reason = 'retention', updated_at = now()
            WHERE status = 'ready' AND retention_until IS NOT NULL AND retention_until < now();
            """);
        return await cmd.ExecuteNonQueryAsync(ct);
    }

    private static void AddScope(NpgsqlCommand cmd, MeetAccessScope scope)
    {
        cmd.Parameters.AddWithValue("all", scope.All);
        cmd.Parameters.AddWithValue("circles", scope.CircleIds);
    }
}
