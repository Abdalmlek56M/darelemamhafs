using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

public sealed record AttendanceSuggestion(Guid StudentId, Guid UserId, int AttendedMinutes, string SuggestedStatus);

/// <summary>
/// Meeting time as it counts for teaching sessions. Time is attributed to the circle's session
/// that is running when the page reports it. Without a running session (an "open" room used at
/// any time) only the room's own total is kept, and nothing is suggested to the teacher.
/// </summary>
public sealed class LiveKitSessionAttendance(NpgsqlDataSource db)
{
    private const string RunningSession = """
        JOIN LATERAL (
            SELECT ts.id FROM teacher_sessions ts
            WHERE ts.circle_id = r.circle_id AND ts.status = 'in_progress'
            ORDER BY ts.started_at DESC LIMIT 1
        ) running ON TRUE
        """;

    /// <summary>
    /// Statements run just before a seat is updated, with the parameters <c>@rid</c> and <c>@uid</c>.
    /// <paramref name="gate"/> is the same admission condition the seat update uses.
    /// </summary>
    internal static string AttributeSql(string kind, string gate)
    {
        // Joining starts the clock; the time before it was not spent in the meeting.
        var seconds = kind == "join" ? "0" : LiveKitRoomSql.ElapsedSecondsExpr("p.");
        return $"""
            INSERT INTO livekit_session_attendance AS a (session_id, user_id, room_id, role, attended_seconds)
            SELECT running.id, p.user_id, p.room_id, p.role, {seconds}
            FROM livekit_room_participants p
            JOIN livekit_rooms r ON r.id = p.room_id
            {RunningSession}
            WHERE p.room_id = @rid AND p.user_id = @uid{gate}
            ON CONFLICT (session_id, user_id) DO UPDATE
            SET attended_seconds = a.attended_seconds + EXCLUDED.attended_seconds,
                room_id = EXCLUDED.room_id, last_seen_at = now();
            UPDATE livekit_rooms SET session_id = linked.id
            FROM (SELECT running.id FROM livekit_rooms r {RunningSession} WHERE r.id = @rid) linked
            WHERE livekit_rooms.id = @rid AND livekit_rooms.session_id IS NULL;
            """;
    }

    /// <summary>The circle, its teacher and the teacher who ran a teaching session; null when the session does not exist.</summary>
    public async Task<(Guid CircleId, Guid? CircleTeacherId, Guid SessionTeacherId)?> GetSessionOwnerAsync(Guid sessionId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            SELECT ts.circle_id, c.teacher_id, ts.teacher_id
            FROM teacher_sessions ts JOIN circles c ON c.id = ts.circle_id
            WHERE ts.id = @sid;
            """);
        cmd.Parameters.AddWithValue("sid", sessionId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return (reader.GetGuid(0), reader.IsDBNull(1) ? null : reader.GetGuid(1), reader.GetGuid(2));
    }

    public async Task<(Guid? RoomId, int TeacherAttendedMinutes, IReadOnlyList<AttendanceSuggestion> Students)>
        GetSuggestionsAsync(Guid sessionId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            SELECT a.room_id, a.role, a.user_id, u.student_id, a.attended_seconds
            FROM livekit_session_attendance a
            JOIN app_users u ON u.id = a.user_id
            WHERE a.session_id = @sid
            ORDER BY a.last_seen_at DESC;
            """);
        cmd.Parameters.AddWithValue("sid", sessionId);
        Guid? roomId = null;
        var teacherSeconds = 0;
        var students = new List<AttendanceSuggestion>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            roomId ??= reader.GetGuid(0);
            var seconds = reader.GetInt32(4);
            if (reader.GetString(1) == "host") teacherSeconds = Math.Max(teacherSeconds, seconds);
            else if (!reader.IsDBNull(3))
            {
                students.Add(new AttendanceSuggestion(
                    reader.GetGuid(3), reader.GetGuid(2), Minutes(seconds),
                    LiveKitRoomPolicy.SuggestAttendanceStatus(seconds)));
            }
        }
        return (roomId, Minutes(teacherSeconds), students);
    }

    private static int Minutes(int seconds) => (int)Math.Round(seconds / 60.0, MidpointRounding.AwayFromZero);
}
