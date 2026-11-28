using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Reads the seats the enforcement sweep has to keep honest.</summary>
public sealed class LiveKitEnforcementRepository(NpgsqlDataSource db)
{
    /// <summary>A room nobody has used for this long is left alone.</summary>
    public const int ActiveRoomHours = 12;

    private static readonly string Sql = $"""
        SELECT r.id, r.room_name, p.user_id, p.admission_status, p.muted_by_host, p.speak_allowed,
               c.is_children, r.allow_student_screenshare
        FROM livekit_room_participants p
        JOIN livekit_rooms r ON r.id = p.room_id AND r.status = 'open'
        JOIN circles c ON c.id = r.circle_id
        WHERE p.role <> 'host'
          AND (@room IS NULL OR r.id = @room)
          AND EXISTS (SELECT 1 FROM livekit_room_participants a
                      WHERE a.room_id = r.id AND a.updated_at > now() - interval '{ActiveRoomHours} hours');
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
                speakAllowed: reader.GetBoolean(5));
            list.Add(new RoomSeat(reader.GetGuid(0), reader.GetString(1), reader.GetGuid(2), reader.GetString(3), sources));
        }
        return list;
    }
}
