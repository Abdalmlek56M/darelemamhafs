using Npgsql;

namespace Dar.Modules.Meet.LiveKit.Recording;

public sealed record MergedFile(string Kind, string Label, string LocalPath, long SizeBytes, int? DurationSeconds, string? Sha256);

public sealed record PurgeJob(Guid RecordingId, string Reason, IReadOnlyList<string> Paths, IReadOnlyList<string> ExternalUris);

public sealed record RawPurgeItem(Guid TrackId, Guid RecordingId, string Path);

/// <summary>The queue the post-meeting worker (ffmpeg merge, offload, purge) reads and reports back to.</summary>
public sealed class RecordingWorkerRepository(NpgsqlDataSource db)
{
    /// <summary>Takes the oldest recording waiting for a merge, or one whose merge stalled for an hour.</summary>
    public async Task<MergeJob?> ClaimMergeAsync(int maxAttempts, CancellationToken ct)
    {
        RecordingRow? claimed;
        await using (var cmd = db.CreateCommand($"""
            UPDATE livekit_recordings r
            SET status = 'merging', merge_started_at = now(), merge_attempts = r.merge_attempts + 1, updated_at = now()
            WHERE r.id = (
                SELECT id FROM livekit_recordings
                WHERE (status = 'stopped' OR (status = 'merging' AND merge_started_at < now() - interval '60 minutes'))
                  AND merge_attempts < @max
                ORDER BY started_at FOR UPDATE SKIP LOCKED LIMIT 1)
            RETURNING {RecordingSql.RecordingColumns};
            """))
        {
            cmd.Parameters.AddWithValue("max", maxAttempts);
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            claimed = await reader.ReadAsync(ct) ? RecordingSql.ReadRecording(reader) : null;
        }
        if (claimed is null) return null;

        var tracks = new List<RecordingTrackRow>();
        await using var list = db.CreateCommand($"""
            SELECT {RecordingSql.TrackColumns} FROM livekit_recording_tracks t
            WHERE t.recording_id = @id AND t.status IN ('complete', 'stopped') AND t.file_path IS NOT NULL
            ORDER BY t.started_at NULLS LAST, t.created_at;
            """);
        list.Parameters.AddWithValue("id", claimed.Id);
        await using var rows = await list.ExecuteReaderAsync(ct);
        while (await rows.ReadAsync(ct)) tracks.Add(RecordingSql.ReadTrack(rows));
        return new MergeJob(claimed, tracks);
    }

    public async Task<bool> CompleteMergeAsync(Guid recordingId, IReadOnlyList<MergedFile> files, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        foreach (var file in files)
        {
            await using var insert = new NpgsqlCommand("""
                INSERT INTO livekit_recording_files(recording_id, kind, label, local_path, size_bytes, duration_seconds, sha256)
                SELECT @rid, @kind, @label, @path, @size, @duration, @sha
                WHERE EXISTS (SELECT 1 FROM livekit_recordings WHERE id = @rid AND status = 'merging');
                """, conn, tx);
            insert.Parameters.AddWithValue("rid", recordingId);
            insert.Parameters.AddWithValue("kind", file.Kind);
            insert.Parameters.AddWithValue("label", file.Label);
            insert.Parameters.AddWithValue("path", file.LocalPath);
            insert.Parameters.AddWithValue("size", file.SizeBytes);
            insert.Parameters.AddWithValue("duration", (object?)file.DurationSeconds ?? DBNull.Value);
            insert.Parameters.AddWithValue("sha", (object?)file.Sha256 ?? DBNull.Value);
            await insert.ExecuteNonQueryAsync(ct);
        }
        await using var done = new NpgsqlCommand("""
            UPDATE livekit_recordings SET status = 'ready', error = NULL, updated_at = now()
            WHERE id = @rid AND status = 'merging';
            """, conn, tx);
        done.Parameters.AddWithValue("rid", recordingId);
        var changed = await done.ExecuteNonQueryAsync(ct) == 1;
        await tx.CommitAsync(ct);
        return changed;
    }

    /// <summary>A failed merge goes back to the queue until it used all its attempts, then it stays failed.</summary>
    public async Task FailMergeAsync(Guid recordingId, string error, int maxAttempts, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recordings
            SET status = CASE WHEN merge_attempts >= @max THEN 'failed' ELSE 'stopped' END,
                error = @error, updated_at = now()
            WHERE id = @id AND status = 'merging';
            """);
        cmd.Parameters.AddWithValue("id", recordingId);
        cmd.Parameters.AddWithValue("max", maxAttempts);
        cmd.Parameters.AddWithValue("error", error.Length > 500 ? error[..500] : error);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Records that a merged file now also lives in external storage; the local copy may be dropped.</summary>
    public async Task<bool> MarkOffloadedAsync(Guid fileId, string externalUri, bool localRemoved, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_recording_files
            SET external_uri = @uri, offloaded_at = now(), local_path = CASE WHEN @removed THEN NULL ELSE local_path END
            WHERE id = @id AND deleted_at IS NULL;
            """);
        cmd.Parameters.AddWithValue("id", fileId);
        cmd.Parameters.AddWithValue("uri", externalUri);
        cmd.Parameters.AddWithValue("removed", localRemoved);
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }

    /// <summary>Merged files that still only exist locally and are older than the grace period.</summary>
    public async Task<IReadOnlyList<(Guid FileId, Guid RecordingId, string Path)>> ListToOffloadAsync(int minAgeMinutes, CancellationToken ct)
    {
        var items = new List<(Guid, Guid, string)>();
        await using var cmd = db.CreateCommand("""
            SELECT f.id, f.recording_id, f.local_path FROM livekit_recording_files f
            JOIN livekit_recordings r ON r.id = f.recording_id
            WHERE f.local_path IS NOT NULL AND f.external_uri IS NULL AND f.deleted_at IS NULL
              AND r.status = 'ready' AND f.created_at < now() - make_interval(mins => @age)
            ORDER BY f.created_at LIMIT 50;
            """);
        cmd.Parameters.AddWithValue("age", minAgeMinutes);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) items.Add((reader.GetGuid(0), reader.GetGuid(1), reader.GetString(2)));
        return items;
    }

    public async Task<IReadOnlyList<PurgeJob>> ListPurgeJobsAsync(CancellationToken ct)
    {
        var jobs = new List<PurgeJob>();
        await using var cmd = db.CreateCommand("""
            SELECT r.id, COALESCE(r.purge_reason, ''),
                   COALESCE((SELECT array_agg(f.local_path) FROM livekit_recording_files f
                             WHERE f.recording_id = r.id AND f.local_path IS NOT NULL), '{}'),
                   COALESCE((SELECT array_agg(f.external_uri) FROM livekit_recording_files f
                             WHERE f.recording_id = r.id AND f.external_uri IS NOT NULL), '{}'),
                   COALESCE((SELECT array_agg(t.file_path) FROM livekit_recording_tracks t
                             WHERE t.recording_id = r.id AND t.file_path IS NOT NULL), '{}')
            FROM livekit_recordings r
            WHERE r.purge_requested_at IS NOT NULL AND r.purged_at IS NULL
            ORDER BY r.purge_requested_at LIMIT 50;
            """);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var paths = reader.GetFieldValue<string[]>(2).Concat(reader.GetFieldValue<string[]>(4)).ToArray();
            jobs.Add(new PurgeJob(reader.GetGuid(0), reader.GetString(1), paths, reader.GetFieldValue<string[]>(3)));
        }
        return jobs;
    }

    public async Task<bool> ConfirmPurgedAsync(Guid recordingId, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        await using var files = new NpgsqlCommand("""
            UPDATE livekit_recording_files SET deleted_at = now(), local_path = NULL
            WHERE recording_id = @id AND deleted_at IS NULL;
            UPDATE livekit_recording_tracks SET file_path = NULL WHERE recording_id = @id;
            """, conn, tx);
        files.Parameters.AddWithValue("id", recordingId);
        await files.ExecuteNonQueryAsync(ct);
        await using var rec = new NpgsqlCommand("""
            UPDATE livekit_recordings SET purged_at = now(),
                status = CASE WHEN status = 'expired' THEN 'expired' ELSE 'deleted' END, updated_at = now()
            WHERE id = @id AND purge_requested_at IS NOT NULL AND purged_at IS NULL;
            """, conn, tx);
        rec.Parameters.AddWithValue("id", recordingId);
        var changed = await rec.ExecuteNonQueryAsync(ct) == 1;
        await tx.CommitAsync(ct);
        return changed;
    }

    /// <summary>Raw track files of merged recordings older than the keep period, ready to be removed.</summary>
    public async Task<IReadOnlyList<RawPurgeItem>> ListRawToPurgeAsync(int keepDays, CancellationToken ct)
    {
        var items = new List<RawPurgeItem>();
        await using var cmd = db.CreateCommand("""
            SELECT t.id, t.recording_id, t.file_path FROM livekit_recording_tracks t
            JOIN livekit_recordings r ON r.id = t.recording_id
            WHERE t.file_path IS NOT NULL AND r.status = 'ready'
              AND r.updated_at < now() - make_interval(days => @days)
              AND EXISTS (SELECT 1 FROM livekit_recording_files f
                          WHERE f.recording_id = r.id AND f.deleted_at IS NULL
                            AND (f.external_uri IS NOT NULL OR f.local_path IS NOT NULL))
            ORDER BY r.updated_at LIMIT 200;
            """);
        cmd.Parameters.AddWithValue("days", keepDays);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) items.Add(new RawPurgeItem(reader.GetGuid(0), reader.GetGuid(1), reader.GetString(2)));
        return items;
    }

    public async Task ConfirmRawPurgedAsync(IReadOnlyList<Guid> trackIds, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("UPDATE livekit_recording_tracks SET file_path = NULL, updated_at = now() WHERE id = ANY(@ids);");
        cmd.Parameters.AddWithValue("ids", trackIds.ToArray());
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
