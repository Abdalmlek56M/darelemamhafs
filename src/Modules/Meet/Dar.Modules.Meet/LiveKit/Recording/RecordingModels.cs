namespace Dar.Modules.Meet.LiveKit.Recording;

public sealed record RecordingRow(
    Guid Id, Guid? RoomId, string RoomName, Guid? CircleId, Guid? SessionId, string Title, string Mode,
    string Status, DateTimeOffset StartedAt, DateTimeOffset? EndedAt, int? DurationSeconds,
    DateTimeOffset? RetentionUntil, string? Error);

public sealed record RecordingTrackRow(
    Guid Id, Guid RecordingId, string TrackSid, string? EgressId, string Identity, string Name,
    string Source, string Kind, string Status, int Attempts, string? FilePath, long? SizeBytes,
    long? DurationMs, DateTimeOffset? StartedAt, DateTimeOffset? EndedAt, string? Error);

public sealed record RecordingFileRow(
    Guid Id, Guid RecordingId, string Kind, string Label, string? LocalPath, string? ExternalUri,
    long SizeBytes, int? DurationSeconds, string? Sha256, DateTimeOffset? OffloadedAt, DateTimeOffset? DeletedAt);

/// <summary>What the host's screen shows and what a worker needs to merge one meeting.</summary>
public sealed record MergeJob(RecordingRow Recording, IReadOnlyList<RecordingTrackRow> Tracks);

internal static class RecordingSql
{
    public const string RecordingColumns = """
        r.id, r.room_id, r.room_name, r.circle_id, r.session_id, r.title, r.mode, r.status,
        r.started_at, r.ended_at, r.duration_seconds, r.retention_until, r.error
        """;

    public const string TrackColumns = """
        t.id, t.recording_id, t.track_sid, t.egress_id, t.participant_identity, t.participant_name,
        t.source, t.kind, t.status, t.attempts, t.file_path, t.size_bytes, t.duration_ms,
        t.started_at, t.ended_at, t.error
        """;

    public const string FileColumns = """
        f.id, f.recording_id, f.kind, f.label, f.local_path, f.external_uri, f.size_bytes,
        f.duration_seconds, f.sha256, f.offloaded_at, f.deleted_at
        """;

    public static RecordingRow ReadRecording(Npgsql.NpgsqlDataReader r) => new(
        r.GetGuid(0), r.IsDBNull(1) ? null : r.GetGuid(1), r.GetString(2),
        r.IsDBNull(3) ? null : r.GetGuid(3), r.IsDBNull(4) ? null : r.GetGuid(4), r.GetString(5),
        r.GetString(6), r.GetString(7), r.GetFieldValue<DateTimeOffset>(8),
        r.IsDBNull(9) ? null : r.GetFieldValue<DateTimeOffset>(9),
        r.IsDBNull(10) ? null : r.GetInt32(10),
        r.IsDBNull(11) ? null : r.GetFieldValue<DateTimeOffset>(11),
        r.IsDBNull(12) ? null : r.GetString(12));

    public static RecordingTrackRow ReadTrack(Npgsql.NpgsqlDataReader r) => new(
        r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.IsDBNull(3) ? null : r.GetString(3), r.GetString(4),
        r.GetString(5), r.GetString(6), r.GetString(7), r.GetString(8), r.GetInt32(9),
        r.IsDBNull(10) ? null : r.GetString(10), r.IsDBNull(11) ? null : r.GetInt64(11),
        r.IsDBNull(12) ? null : r.GetInt64(12),
        r.IsDBNull(13) ? null : r.GetFieldValue<DateTimeOffset>(13),
        r.IsDBNull(14) ? null : r.GetFieldValue<DateTimeOffset>(14),
        r.IsDBNull(15) ? null : r.GetString(15));

    public static RecordingFileRow ReadFile(Npgsql.NpgsqlDataReader r) => new(
        r.GetGuid(0), r.GetGuid(1), r.GetString(2), r.GetString(3),
        r.IsDBNull(4) ? null : r.GetString(4), r.IsDBNull(5) ? null : r.GetString(5), r.GetInt64(6),
        r.IsDBNull(7) ? null : r.GetInt32(7), r.IsDBNull(8) ? null : r.GetString(8),
        r.IsDBNull(9) ? null : r.GetFieldValue<DateTimeOffset>(9),
        r.IsDBNull(10) ? null : r.GetFieldValue<DateTimeOffset>(10));
}
