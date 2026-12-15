using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

public sealed record CircleMeta(
    Guid Id,
    string Name,
    Guid? TeacherId,
    bool IsChildren);

public sealed record LiveKitRoomRecord(
    Guid Id,
    string RoomName,
    string InviteCode,
    Guid CircleId,
    string CircleName,
    Guid? CircleTeacherId,
    bool IsChildren,
    Guid? SessionId,
    string Title,
    string AccessMode,
    bool WaitingRoomEnabled,
    bool AllowStudentScreenshare,
    string Status,
    DateTimeOffset CreatedAt,
    bool GuestAccess,
    string RecordingMode = "none",
    bool RecordingPaused = false);

public sealed record ParticipantStateRecord(
    Guid Id,
    Guid RoomId,
    Guid UserId,
    string Username,
    string DisplayName,
    string Role,
    string AdmissionStatus,
    bool MutedByHost,
    DateTimeOffset? FirstJoinedAt,
    DateTimeOffset? LastJoinedAt,
    DateTimeOffset? LastLeftAt,
    int AttendedSeconds,
    bool IsConnected,
    bool Removed,
    bool IsWaiting,
    bool SpeakAllowed,
    bool IsGuest);

/// <summary>
/// Shared SQL fragments and data readers used by LiveKit repositories.
/// </summary>
internal static class LiveKitRoomSql
{
    public const string RoomSelect = """
        SELECT r.id, r.room_name, r.invite_code, r.circle_id, c.name, c.teacher_id, c.is_children,
               r.session_id, r.title, r.access_mode, r.waiting_room_enabled, r.allow_student_screenshare,
               r.status, r.created_at, r.guest_access, r.recording_mode, r.recording_paused
        FROM livekit_rooms r
        JOIN circles c ON c.id = r.circle_id
        """;

    /// <summary>A pending participant counts as waiting only while their page keeps asking to enter.</summary>
    public const int WaitingWindowSeconds = 90;

    private const string SeatColumns =
        "id, room_id, admission_status, muted_by_host, first_joined_at, last_joined_at, last_left_at, "
        + "attended_seconds, is_connected, removed_at, last_requested_at, speak_allowed";

    /// <summary>
    /// Every seat in a room, accounts and guests alike. <c>user_id</c> is the LiveKit identity:
    /// the account id, or the guest row id.
    /// </summary>
    public static readonly string ParticipantSelect = $"""
        SELECT p.id, p.room_id, p.user_id, p.username, p.display_name, p.role, p.admission_status,
               p.muted_by_host, p.first_joined_at, p.last_joined_at, p.last_left_at,
               p.attended_seconds, p.is_connected, p.removed_at IS NOT NULL,
               COALESCE(p.admission_status = 'pending'
                   AND p.last_requested_at > now() - interval '{WaitingWindowSeconds} seconds', FALSE),
               p.speak_allowed, p.is_guest
        FROM (
            SELECT {SeatColumns}, s.user_id, u.username, u.display_name, s.role, FALSE AS is_guest
            FROM livekit_room_participants s
            JOIN LATERAL (SELECT username, display_name FROM app_users WHERE app_users.id = s.user_id) u ON TRUE
            UNION ALL
            SELECT {SeatColumns}, s.id, '', s.display_name, 'participant', TRUE
            FROM livekit_room_guests s
        ) p
        """;

    public static string ElapsedSecondsExpr(string prefix = "") => $"""
        CASE
            WHEN {prefix}is_connected AND {prefix}last_joined_at IS NOT NULL
            THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (now() - {prefix}last_joined_at)))::int)
            ELSE 0
        END
        """;

    public static LiveKitRoomRecord ReadRoom(NpgsqlDataReader r) => new(
        r.GetGuid(0),
        r.GetString(1),
        r.GetString(2),
        r.GetGuid(3),
        r.GetString(4),
        r.IsDBNull(5) ? null : r.GetGuid(5),
        r.GetBoolean(6),
        r.IsDBNull(7) ? null : r.GetGuid(7),
        r.GetString(8),
        r.GetString(9),
        r.GetBoolean(10),
        r.GetBoolean(11),
        r.GetString(12),
        r.GetFieldValue<DateTimeOffset>(13),
        r.GetBoolean(14),
        r.GetString(15),
        r.GetBoolean(16));

    public static ParticipantStateRecord ReadParticipant(NpgsqlDataReader r) => new(
        r.GetGuid(0),
        r.GetGuid(1),
        r.GetGuid(2),
        r.GetString(3),
        r.GetString(4),
        r.GetString(5),
        r.GetString(6),
        r.GetBoolean(7),
        r.IsDBNull(8) ? null : r.GetFieldValue<DateTimeOffset>(8),
        r.IsDBNull(9) ? null : r.GetFieldValue<DateTimeOffset>(9),
        r.IsDBNull(10) ? null : r.GetFieldValue<DateTimeOffset>(10),
        r.GetInt32(11),
        r.GetBoolean(12),
        r.GetBoolean(13),
        r.GetBoolean(14),
        r.GetBoolean(15),
        r.GetBoolean(16));
}
