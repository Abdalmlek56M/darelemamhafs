using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Reads the seats the enforcement sweep has to keep honest.</summary>
public sealed class LiveKitEnforcementRepository(NpgsqlDataSource db)
{
    /// <summary>A room nobody has used for this long is left alone.</summary>
    public const int ActiveRoomHours = 12;

    private static readonly string Sql = $"""
        WITH seats AS (
            SELECT room_id, user_id AS identity, admission_status, muted_by_host, speak_allowed,
                   updated_at, FALSE AS is_guest
            FROM livekit_room_participants WHERE role <> 'host'
            UNION ALL
            SELECT room_id, id, admission_status, muted_by_host, speak_allowed, updated_at, TRUE
            FROM livekit_room_guests
        )
        SELECT r.id, r.room_name, s.identity,
               -- Closing the room to guests puts out the guests already in it.
               CASE WHEN s.is_guest AND NOT r.guest_access THEN 'denied' ELSE s.admission_status END,
               s.muted_by_host, s.speak_allowed, c.is_children, r.allow_student_screenshare, s.is_guest,
               (st.state -> 'grants' -> (s.identity::text) ->> 'share')::boolean
        FROM seats s
        JOIN livekit_rooms r ON r.id = s.room_id AND r.status = 'open'
        JOIN circles c ON c.id = r.circle_id
        LEFT JOIN livekit_room_state st ON st.room_id = r.id
        WHERE (@room IS NULL OR r.id = @room)
          AND (EXISTS (SELECT 1 FROM livekit_room_participants a
                       WHERE a.room_id = r.id AND a.updated_at > now() - interval '{ActiveRoomHours} hours')
               OR s.updated_at > now() - interval '{ActiveRoomHours} hours');
        """;

    public async Task<IReadOnlyList<RoomSeat>> ListActiveSeatsAsync(Guid? roomId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(Sql);
        cmd.Parameters.Add(new NpgsqlParameter("room", NpgsqlDbType.Uuid) { Value = (object?)roomId ?? DBNull.Value });
        var list = new List<RoomSeat>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var sources = LiveKitRoomPolicy.ResolvePublishSources(
                isHost: false,
                isChildrenCircle: reader.GetBoolean(6),
                allowStudentScreenshare: reader.GetBoolean(7),
                mutedByHost: reader.GetBoolean(4),
                speakAllowed: reader.GetBoolean(5),
                isGuest: reader.GetBoolean(8),
                shareGrant: reader.IsDBNull(9) ? null : reader.GetBoolean(9));
            list.Add(new RoomSeat(reader.GetGuid(0), reader.GetString(1), reader.GetGuid(2), reader.GetString(3), sources));
        }
        return list;
    }
}
