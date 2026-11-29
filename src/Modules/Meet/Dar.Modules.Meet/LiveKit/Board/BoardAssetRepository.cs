using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

public sealed record BoardAsset(string ContentType, byte[] Content);

/// <summary>Images placed on the board, kept only while the meeting is open.</summary>
public sealed class BoardAssetRepository(NpgsqlDataSource db)
{
    public const int MaxBytes = 3 * 1024 * 1024;
    public const int MaxPerRoom = 60;

    /// <summary>The real image type read from the first bytes; null for anything else.</summary>
    public static string? SniffImageType(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length < 12) return null;
        if (bytes[..4].SequenceEqual<byte>([0x89, 0x50, 0x4E, 0x47])) return "image/png";
        if (bytes[..3].SequenceEqual<byte>([0xFF, 0xD8, 0xFF])) return "image/jpeg";
        return bytes[..4].SequenceEqual("RIFF"u8) && bytes[8..12].SequenceEqual("WEBP"u8) ? "image/webp" : null;
    }

    /// <summary>Null when the room already holds as many images as it may.</summary>
    public async Task<Guid?> AddAsync(Guid roomId, Guid author, string contentType, byte[] content, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            INSERT INTO livekit_board_assets(room_id, content_type, content, byte_size, created_by)
            SELECT @rid, @type, @content, @size, @author
            WHERE (SELECT count(*) FROM livekit_board_assets WHERE room_id = @rid) < @max
            RETURNING id;
            """);
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("type", contentType);
        cmd.Parameters.AddWithValue("content", content);
        cmd.Parameters.AddWithValue("size", content.Length);
        cmd.Parameters.AddWithValue("author", author);
        cmd.Parameters.AddWithValue("max", MaxPerRoom);
        return await cmd.ExecuteScalarAsync(ct) is Guid id ? id : null;
    }

    public async Task<BoardAsset?> GetAsync(Guid roomId, Guid assetId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(
            "SELECT content_type, content FROM livekit_board_assets WHERE room_id = @rid AND id = @id;");
        cmd.Parameters.AddWithValue("rid", roomId);
        cmd.Parameters.AddWithValue("id", assetId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct)
            ? new BoardAsset(reader.GetString(0), reader.GetFieldValue<byte[]>(1))
            : null;
    }
}
