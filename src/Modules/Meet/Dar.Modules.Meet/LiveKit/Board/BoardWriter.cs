using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Applies the operations of one batch inside its transaction.</summary>
internal sealed class BoardWriter(
    NpgsqlConnection conn, NpgsqlTransaction tx, RoomCaller caller, SeatPermissions permissions, long rev)
{
    public long Rev => rev;

    public async Task<(BoardObject? Item, BoardRefusal? Refusal)> ApplyAsync(
        BoardOperation op, int index, CancellationToken ct)
    {
        var existing = await FindAsync(op.Id!, ct);
        if (existing is { } found && !caller.IsHost && found.Author != caller.Identity)
            return (null, BoardRefusal.NotYours);
        // Otherwise anyone could bring back, by its id, what the host deleted or cleared.
        if (op.Op != "delete" && existing is { Deleted: true } && !caller.IsHost)
            return (null, BoardRefusal.Removed);
        if (op.Op == "delete")
        {
            if (existing is null) return (null, null);
            if (!BoardRules.MayWrite(permissions, existing.Value.Layer)) return (null, BoardRefusal.NotAllowed);
            return (await DeleteAsync(op.Id!, ct), null);
        }

        // An object stays on the layer it was created on.
        var layer = existing?.Layer ?? op.Layer!;
        var data = op.Data!.Value;
        var isImage = BoardRules.TypeOf(data) == "image";
        // Putting a picture where there was none, or another picture, is sharing a file.
        var addsPicture = isImage && existing?.Asset != BoardRules.AssetOf(data);
        if (!BoardRules.MayWrite(permissions, layer) || (addsPicture && !permissions.Files))
            return (null, BoardRefusal.NotAllowed);
        if (isImage && !await HasAssetAsync(BoardRules.AssetOf(data)!.Value, ct))
            return (null, BoardRefusal.MissingImage);
        return (await PutAsync(op.Id!, layer, data.GetRawText(), index, ct), null);
    }

    public async Task<long> CountAsync(CancellationToken ct)
    {
        await using var cmd = Command("SELECT count(*) FROM livekit_board_objects WHERE room_id = @rid AND NOT deleted;");
        return (long)(await cmd.ExecuteScalarAsync(ct))!;
    }

    public async Task AdvanceAsync(CancellationToken ct)
    {
        await using var cmd = Command("UPDATE livekit_room_state SET board_rev = @rev WHERE room_id = @rid;");
        cmd.Parameters.AddWithValue("rev", rev);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private async Task<(Guid Author, string Layer, Guid? Asset, bool Deleted)?> FindAsync(string id, CancellationToken ct)
    {
        await using var cmd = Command(
            """
            SELECT author, layer, CASE WHEN data->>'type' = 'image' THEN data->>'assetId' END, deleted
            FROM livekit_board_objects WHERE room_id = @rid AND object_id = @id;
            """);
        cmd.Parameters.AddWithValue("id", id);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        Guid? asset = reader.IsDBNull(2) ? null : Guid.Parse(reader.GetString(2));
        return (reader.GetGuid(0), reader.GetString(1), asset, reader.GetBoolean(3));
    }

    private async Task<bool> HasAssetAsync(Guid assetId, CancellationToken ct)
    {
        await using var cmd = Command(
            "SELECT EXISTS(SELECT 1 FROM livekit_board_assets WHERE room_id = @rid AND id = @id);");
        cmd.Parameters.AddWithValue("id", assetId);
        return (bool)(await cmd.ExecuteScalarAsync(ct))!;
    }

    private async Task<BoardObject?> PutAsync(string id, string layer, string json, int index, CancellationToken ct)
    {
        // Later objects are drawn above earlier ones; the position is fixed at creation.
        await using var cmd = Command($"""
            INSERT INTO livekit_board_objects(room_id, object_id, layer, data, author, position, rev)
            VALUES (@rid, @id, @layer, @data, @author, @position, @rev)
            ON CONFLICT (room_id, object_id) DO UPDATE
            SET data = EXCLUDED.data, deleted = FALSE, rev = EXCLUDED.rev, updated_at = now()
            RETURNING {BoardRepository.Columns};
            """);
        cmd.Parameters.AddWithValue("id", id);
        cmd.Parameters.AddWithValue("layer", layer);
        cmd.Parameters.Add(new NpgsqlParameter("data", NpgsqlDbType.Jsonb) { Value = json });
        cmd.Parameters.AddWithValue("author", caller.Identity);
        cmd.Parameters.AddWithValue("position", rev * 1000 + index);
        cmd.Parameters.AddWithValue("rev", rev);
        return (await BoardRepository.ReadAsync(cmd, ct)).FirstOrDefault();
    }

    private async Task<BoardObject?> DeleteAsync(string id, CancellationToken ct)
    {
        await using var cmd = Command($"""
            UPDATE livekit_board_objects SET deleted = TRUE, rev = @rev, updated_at = now()
            WHERE room_id = @rid AND object_id = @id
            RETURNING {BoardRepository.Columns};
            """);
        cmd.Parameters.AddWithValue("id", id);
        cmd.Parameters.AddWithValue("rev", rev);
        return (await BoardRepository.ReadAsync(cmd, ct)).FirstOrDefault();
    }

    private NpgsqlCommand Command(string sql)
    {
        var cmd = new NpgsqlCommand(sql, conn, tx);
        cmd.Parameters.AddWithValue("rid", caller.Room.Id);
        return cmd;
    }
}
