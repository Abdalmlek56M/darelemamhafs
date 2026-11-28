using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>
/// Manages LiveKit room participant state, host moderation flags, and attendance duration tracking.
/// </summary>
public sealed class LiveKitParticipantRepository(NpgsqlDataSource db)
{
    public async Task<ParticipantStateRecord> UpsertParticipantOnTokenRequestAsync(
        Guid roomId,
        Guid userId,
        string role,
        bool waitingRoomEnabled,
        CancellationToken ct)
    {
        var defaultStatus = role == "host" || !waitingRoomEnabled ? "admitted" : "pending";
        await using var cmd = db.CreateCommand("""
            INSERT INTO livekit_room_participants AS p (room_id, user_id, role, admission_status, last_requested_at)
            VALUES (@roomId, @userId, @role, @status, now())
            ON CONFLICT (room_id, user_id) DO UPDATE
            SET role = EXCLUDED.role,
                -- Order matters: a ban is final; a removed participant waits for the host;
                -- otherwise a closed waiting room lets everyone in, including earlier denials.
                admission_status = CASE
                    WHEN p.admission_status = 'banned' THEN 'banned'
                    WHEN EXCLUDED.role = 'host' THEN 'admitted'
                    WHEN p.removed_at IS NOT NULL THEN p.admission_status
                    WHEN NOT @waitingRoom THEN 'admitted'
                    ELSE p.admission_status
                END,
                removed_at = CASE WHEN EXCLUDED.role = 'host' THEN NULL ELSE p.removed_at END,
                last_requested_at = now(),
                updated_at = now();
            """);
        cmd.Parameters.AddWithValue("roomId", roomId);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("role", role);
        cmd.Parameters.AddWithValue("status", defaultStatus);
        cmd.Parameters.AddWithValue("waitingRoom", waitingRoomEnabled);
        await cmd.ExecuteNonQueryAsync(ct);

        return (await GetParticipantAsync(roomId, userId, ct))!;
    }

    public async Task<ParticipantStateRecord?> GetParticipantAsync(Guid roomId, Guid userId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(LiveKitRoomSql.ParticipantSelect + " WHERE p.room_id = @rid AND p.user_id = @uid LIMIT 1;");
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("uid", userId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? LiveKitRoomSql.ReadParticipant(reader) : null;
    }

    public async Task<IReadOnlyList<ParticipantStateRecord>> ListParticipantsAsync(Guid roomId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(LiveKitRoomSql.ParticipantSelect + " WHERE p.room_id = @rid ORDER BY CASE p.role WHEN 'host' THEN 0 ELSE 1 END, p.display_name;");
        cmd.Parameters.AddWithValue("rid", roomId);
        var list = new List<ParticipantStateRecord>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) list.Add(LiveKitRoomSql.ReadParticipant(reader));
        return list;
    }

    public async Task ModerateParticipantAsync(Guid roomId, Guid targetUserId, string action, CancellationToken ct)
    {
        var setClause = action switch
        {
            // "unmute" is the host's "allow to speak"; leaving the meeting for any reason withdraws it.
            "mute" => "muted_by_host = TRUE, speak_allowed = FALSE",
            "unmute" => "muted_by_host = FALSE, speak_allowed = TRUE",
            "admit" => "admission_status = 'admitted', removed_at = NULL",
            "deny" => "admission_status = 'denied', speak_allowed = FALSE, is_connected = FALSE",
            // Not waiting until they ask again, so the host is not alerted by the removal itself.
            "remove" => "admission_status = 'pending', removed_at = now(), last_requested_at = NULL, speak_allowed = FALSE, is_connected = FALSE",
            "ban" => "admission_status = 'banned', speak_allowed = FALSE, is_connected = FALSE",
            _ => throw new ArgumentOutOfRangeException(nameof(action)),
        };
        // The identity belongs to exactly one of the two seat tables.
        await using var cmd = db.CreateCommand($"""
            UPDATE livekit_room_participants SET {setClause}, updated_at = now() WHERE room_id = @rid AND user_id = @uid;
            UPDATE livekit_room_guests SET {setClause}, updated_at = now() WHERE room_id = @rid AND id = @uid;
            """);
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("uid", targetUserId);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<int> RecordAttendanceEventAsync(Guid roomId, Guid userId, string kind, CancellationToken ct)
    {
        var elapsed = LiveKitRoomSql.ElapsedSecondsExpr();
        var change = kind switch
        {
            "join" => "first_joined_at = COALESCE(first_joined_at, now()), last_joined_at = now(), is_connected = TRUE",
            "heartbeat" => $"attended_seconds = attended_seconds + {elapsed}, last_joined_at = now(), is_connected = TRUE",
            "leave" => $"attended_seconds = attended_seconds + {elapsed}, last_left_at = now(), is_connected = FALSE",
            _ => throw new ArgumentOutOfRangeException(nameof(kind)),
        };
        // Only someone admitted is counted as present; leaving is always recorded.
        var gate = kind == "leave" ? "" : " AND admission_status = 'admitted'";
        var sql = $"""
            WITH account AS (
                UPDATE livekit_room_participants SET {change}, updated_at = now()
                WHERE room_id = @rid AND user_id = @uid{gate} RETURNING attended_seconds
            ), guest AS (
                UPDATE livekit_room_guests SET {change}, updated_at = now()
                WHERE room_id = @rid AND id = @uid{gate} RETURNING attended_seconds
            )
            SELECT attended_seconds FROM account UNION ALL SELECT attended_seconds FROM guest;
            """;

        await using var cmd = db.CreateCommand(sql);
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("uid", userId);
        var result = await cmd.ExecuteScalarAsync(ct);
        return result is int seconds ? seconds : 0;
    }

    public async Task<(Guid? RoomId, int TeacherAttendedMinutes, IReadOnlyList<(Guid StudentId, Guid UserId, int AttendedMinutes, string SuggestedStatus)> Students)>
        GetSessionAttendanceSuggestionsAsync(Guid sessionId, CancellationToken ct)
    {
        await using var roomCmd = db.CreateCommand("""
            SELECT r.id
            FROM livekit_rooms r
            WHERE r.session_id = @sid
            ORDER BY r.created_at DESC
            LIMIT 1;
            """);
        roomCmd.Parameters.AddWithValue("sid", sessionId);
        var roomObj = await roomCmd.ExecuteScalarAsync(ct);
        if (roomObj is not Guid roomId)
            return (null, 0, []);

        var teacherSeconds = 0;
        var students = new List<(Guid, Guid, int, string)>();
        var partSql = $"""
            SELECT p.role, p.user_id, u.student_id,
                   p.attended_seconds + {LiveKitRoomSql.ElapsedSecondsExpr("p.")} AS effective_seconds
            FROM livekit_room_participants p
            JOIN app_users u ON u.id = p.user_id
            WHERE p.room_id = @rid;
            """;
        await using var partCmd = db.CreateCommand(partSql);
        partCmd.Parameters.AddWithValue("rid", roomId);
        await using var reader = await partCmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var role = reader.GetString(0);
            var userId = reader.GetGuid(1);
            var studentId = reader.IsDBNull(2) ? (Guid?)null : reader.GetGuid(2);
            var seconds = reader.GetInt32(3);
            var minutes = (int)Math.Round(seconds / 60.0, MidpointRounding.AwayFromZero);

            if (role == "host")
            {
                teacherSeconds = Math.Max(teacherSeconds, seconds);
            }
            else if (studentId.HasValue)
            {
                students.Add((studentId.Value, userId, minutes, LiveKitRoomPolicy.SuggestAttendanceStatus(seconds)));
            }
        }

        var teacherMinutes = (int)Math.Round(teacherSeconds / 60.0, MidpointRounding.AwayFromZero);
        return (roomId, teacherMinutes, students);
    }
}
