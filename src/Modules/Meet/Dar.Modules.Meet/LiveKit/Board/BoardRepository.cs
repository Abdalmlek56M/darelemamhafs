using System.Text.Json;
using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Why a batch was refused; the whole batch is rolled back.</summary>
public enum BoardRefusal { NotYours, NotAllowed, MissingImage, Full, Removed }

public sealed record BoardApplyResult(BoardChanges? Changes, BoardRefusal? Refusal);

/// <summary>
/// The stored drawing. Each accepted batch gets the room's next revision, so a client can ask
/// for exactly what it missed. Writers change only their own objects; the host changes any.
/// </summary>
public sealed class BoardRepository(NpgsqlDataSource db)
{
    internal const string Columns = "object_id, layer, data::text, author, position, deleted";

    public async Task<BoardChanges> ReadSinceAsync(Guid roomId, long since, CancellationToken ct)
    {
        // The revision is read first: anything committed later is simply sent again next time.
        await using var head = db.CreateCommand(
            "SELECT COALESCE((SELECT board_rev FROM livekit_room_state WHERE room_id = @rid), 0);");
        head.Parameters.AddWithValue("rid", roomId);
        var rev = (long)(await head.ExecuteScalarAsync(ct))!;
        await using var cmd = db.CreateCommand($"""
            SELECT {Columns} FROM livekit_board_objects
            WHERE room_id = @rid AND rev > @since AND (@since > 0 OR NOT deleted)
            ORDER BY position;
            """);
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("since", since);
        return new BoardChanges(rev, await ReadAsync(cmd, ct));
    }

    public async Task<BoardApplyResult> ApplyAsync(
        RoomCaller caller, IReadOnlyList<BoardOperation> ops, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var current = await RoomStateRepository.LockAsync(conn, tx, caller.Room.Id, ct);
        var writer = new BoardWriter(conn, tx, caller, caller.PermissionsIn(current.State), current.BoardRev + 1);

        var changed = new List<BoardObject>();
        for (var index = 0; index < ops.Count; index++)
        {
            var (item, refusal) = await writer.ApplyAsync(ops[index], index, ct);
            if (refusal is not null) return new BoardApplyResult(null, refusal);
            if (item is not null) changed.Add(item);
        }
        if (await writer.CountAsync(ct) > BoardRules.MaxObjectsPerRoom)
            return new BoardApplyResult(null, BoardRefusal.Full);
        await writer.AdvanceAsync(ct);
        await tx.CommitAsync(ct);
        return new BoardApplyResult(new BoardChanges(writer.Rev, changed), null);
    }

    /// <summary>The host's "clear": every object of one layer.</summary>
    public async Task<BoardChanges> ClearAsync(Guid roomId, string layer, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var rev = (await RoomStateRepository.LockAsync(conn, tx, roomId, ct)).BoardRev + 1;
        await using var cmd = new NpgsqlCommand($"""
            UPDATE livekit_room_state SET board_rev = @rev WHERE room_id = @rid;
            UPDATE livekit_board_objects SET deleted = TRUE, rev = @rev, updated_at = now()
            WHERE room_id = @rid AND layer = @layer AND NOT deleted
            RETURNING {Columns};
            """, conn, tx);
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("rev", rev);
        cmd.Parameters.AddWithValue("layer", layer);
        var removed = await ReadAsync(cmd, ct);
        await tx.CommitAsync(ct);
        return new BoardChanges(rev, removed);
    }

    internal static async Task<List<BoardObject>> ReadAsync(NpgsqlCommand cmd, CancellationToken ct)
    {
        var list = new List<BoardObject>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var deleted = reader.GetBoolean(5);
            using var data = JsonDocument.Parse(deleted ? "{}" : reader.GetString(2));
            list.Add(new BoardObject(
                reader.GetString(0), reader.GetString(1), data.RootElement.Clone(),
                reader.GetGuid(3), reader.GetInt64(4), deleted));
        }
        return list;
    }
}
