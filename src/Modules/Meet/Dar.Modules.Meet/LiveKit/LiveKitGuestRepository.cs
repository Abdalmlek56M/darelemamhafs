using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

public enum GuestEntry { Accepted, Banned, Crowded }

/// <summary>Guest seats: entering, and asking again with the same device key.</summary>
public sealed class LiveKitGuestRepository(NpgsqlDataSource db, LiveKitParticipantRepository seats)
{
    /// <summary>
    /// Creates a waiting seat. A network that carries a ban in this room is refused, so a banned
    /// guest cannot come back by choosing another name or clearing the browser.
    /// </summary>
    public async Task<(GuestEntry Result, Guid GuestId)> EnterAsync(
        Guid roomId, string name, string keyHash, string networkHash, CancellationToken ct)
    {
        await using var check = db.CreateCommand($"""
            SELECT COALESCE(bool_or(admission_status = 'banned' AND network_hash = @network), FALSE),
                   COUNT(*) FILTER (WHERE admission_status = 'pending'
                       AND last_requested_at > now() - interval '{LiveKitRoomSql.WaitingWindowSeconds} seconds')
            FROM livekit_room_guests WHERE room_id = @rid;
            """);
        check.Parameters.AddWithValue("rid", roomId);
        check.Parameters.AddWithValue("network", networkHash);
        await using (var reader = await check.ExecuteReaderAsync(ct))
        {
            await reader.ReadAsync(ct);
            if (reader.GetBoolean(0)) return (GuestEntry.Banned, Guid.Empty);
            if (reader.GetInt64(1) >= LiveKitGuestPolicy.MaxWaitingGuests) return (GuestEntry.Crowded, Guid.Empty);
        }

        await using var insert = db.CreateCommand("""
            INSERT INTO livekit_room_guests(room_id, display_name, key_hash, network_hash, last_requested_at)
            VALUES (@rid, @name, @key, @network, now())
            RETURNING id;
            """);
        insert.Parameters.AddWithValue("rid", roomId);
        insert.Parameters.AddWithValue("name", name);
        insert.Parameters.AddWithValue("key", keyHash);
        insert.Parameters.AddWithValue("network", networkHash);
        return (GuestEntry.Accepted, (Guid)(await insert.ExecuteScalarAsync(ct))!);
    }

    public async Task<ParticipantStateRecord?> FindByKeyAsync(Guid roomId, string keyHash, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(
            "SELECT id FROM livekit_room_guests WHERE room_id = @rid AND key_hash = @key;");
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("key", keyHash);
        return await cmd.ExecuteScalarAsync(ct) is Guid id ? await seats.GetParticipantAsync(roomId, id, ct) : null;
    }

    /// <summary>Marks a guest as still asking to enter and returns their seat.</summary>
    public async Task<ParticipantStateRecord?> RequestAsync(Guid roomId, string keyHash, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE livekit_room_guests SET last_requested_at = now(), updated_at = now()
            WHERE room_id = @rid AND key_hash = @key;
            """);
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("key", keyHash);
        await cmd.ExecuteNonQueryAsync(ct);
        return await FindByKeyAsync(roomId, keyHash, ct);
    }
}
