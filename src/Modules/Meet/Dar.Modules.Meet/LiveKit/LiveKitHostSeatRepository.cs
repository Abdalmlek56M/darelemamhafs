using System.Security.Claims;
using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

public sealed record HostSeat(Guid RoomId, string RoomName, Guid UserId, HostSeatFacts Facts);

/// <summary>Reads the host seats of live rooms together with the account's current rights.</summary>
public sealed class LiveKitHostSeatRepository(NpgsqlDataSource db)
{
    private static readonly string Sql = $"""
        SELECT p.room_id, r.room_name, p.user_id, r.circle_id, c.teacher_id,
               u.is_active, u.is_locked, u.teacher_id,
               ARRAY(SELECT permission_code FROM user_permissions WHERE user_id = u.id)
        FROM livekit_room_participants p
        JOIN livekit_rooms r ON r.id = p.room_id AND r.status = 'open'
        JOIN circles c ON c.id = r.circle_id
        JOIN app_users u ON u.id = p.user_id
        WHERE p.role = 'host' AND p.updated_at > now() - interval '{LiveKitEnforcementRepository.ActiveRoomHours} hours';
        """;

    public async Task<IReadOnlyList<HostSeat>> ListAsync(CancellationToken ct)
    {
        var rows = new List<(Guid Room, string Name, Guid User, Guid Circle, Guid? CircleTeacher, bool Active, bool Locked, Guid? Teacher, string[] Codes)>();
        await using var connection = await db.OpenConnectionAsync(ct);
        await using (var cmd = new NpgsqlCommand(Sql, connection))
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
                rows.Add((reader.GetGuid(0), reader.GetString(1), reader.GetGuid(2), reader.GetGuid(3),
                    reader.IsDBNull(4) ? null : reader.GetGuid(4), reader.GetBoolean(5), reader.GetBoolean(6),
                    reader.IsDBNull(7) ? null : reader.GetGuid(7), reader.GetFieldValue<string[]>(8)));
        }

        var seats = new List<HostSeat>();
        foreach (var row in rows)
        {
            var scope = await LoadScopeAsync(connection, row.User, row.Codes, ct);
            seats.Add(new HostSeat(row.Room, row.Name, row.User,
                new HostSeatFacts(row.Active, row.Locked, row.Codes, row.Teacher, row.Circle, row.CircleTeacher, scope)));
        }
        return seats;
    }

    // One scope rule for the whole system: the same loader the request pipeline uses.
    private static Task<AccessScope> LoadScopeAsync(NpgsqlConnection connection, Guid userId, string[] codes, CancellationToken ct)
    {
        var claims = codes.Select(code => new Claim("permission", code)).Append(new Claim(ClaimTypes.NameIdentifier, userId.ToString()));
        return ScopeLoader.LoadAsync(connection, new ClaimsPrincipal(new ClaimsIdentity(claims, "database")), ct);
    }

    /// <summary>Takes the host seat away and puts the person back in the waiting list, like a host removal.</summary>
    public async Task DemoteAsync(Guid roomId, Guid userId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_room_participants
            SET role = 'participant', admission_status = 'pending', removed_at = now(), last_requested_at = NULL,
                speak_allowed = FALSE, is_connected = FALSE, updated_at = now()
            WHERE room_id = @room AND user_id = @user AND role = 'host';
            """);
        cmd.Parameters.AddWithValue("room", roomId);
        cmd.Parameters.AddWithValue("user", userId);
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
