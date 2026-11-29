using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>The one row per room that holds the shared state. Changes are serialised by a row lock.</summary>
public sealed class RoomStateRepository(NpgsqlDataSource db)
{
    public async Task<VersionedRoomState> GetAsync(Guid roomId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(
            "SELECT version, state::text, board_rev FROM livekit_room_state WHERE room_id = @rid;");
        cmd.Parameters.AddWithValue("rid", roomId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct)
            ? new VersionedRoomState(reader.GetInt64(0), RoomState.Parse(reader.GetString(1)), reader.GetInt64(2))
            : new VersionedRoomState(0, new RoomState(), 0);
    }

    public async Task<VersionedRoomState> UpdateAsync(
        Guid roomId, Func<RoomState, RoomState> change, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var current = await LockAsync(conn, tx, roomId, ct);
        var next = change(current.State);

        await using var write = new NpgsqlCommand("""
            UPDATE livekit_room_state SET version = version + 1, state = @state, updated_at = now()
            WHERE room_id = @rid RETURNING version;
            """, conn, tx);
        write.Parameters.AddWithValue("rid", roomId);
        write.Parameters.Add(new NpgsqlParameter("state", NpgsqlDbType.Jsonb) { Value = next.Serialize() });
        var version = (long)(await write.ExecuteScalarAsync(ct))!;
        await tx.CommitAsync(ct);
        return new VersionedRoomState(version, next, current.BoardRev);
    }

    /// <summary>Creates the row if needed and holds it until the transaction ends.</summary>
    internal static async Task<VersionedRoomState> LockAsync(
        NpgsqlConnection conn, NpgsqlTransaction tx, Guid roomId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("""
            INSERT INTO livekit_room_state(room_id) VALUES (@rid) ON CONFLICT (room_id) DO NOTHING;
            SELECT version, state::text, board_rev FROM livekit_room_state WHERE room_id = @rid FOR UPDATE;
            """, conn, tx);
        cmd.Parameters.AddWithValue("rid", roomId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        return new VersionedRoomState(reader.GetInt64(0), RoomState.Parse(reader.GetString(1)), reader.GetInt64(2));
    }
}
