using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>
/// Housekeeping between the database and LiveKit: an ended meeting cannot be reopened with an
/// old token, and a seat whose page vanished stops counting as present.
/// </summary>
public sealed class LiveKitRoomJanitor(NpgsqlDataSource db, LiveKitServerClient server)
{
    /// <summary>A page reports every 30 seconds; this allows for three missed reports.</summary>
    public const int StaleSeconds = 120;

    public async Task SweepAsync(CancellationToken ct)
    {
        await CloseStaleSeatsAsync(ct);
        await DeleteEndedRoomsAsync(ct);
    }

    /// <summary>
    /// LiveKit creates a room again when someone connects with a token that has not expired, so
    /// any running room whose meeting has ended is deleted, which also disconnects whoever is in it.
    /// </summary>
    public async Task DeleteEndedRoomsAsync(CancellationToken ct)
    {
        var running = await server.ListRoomNamesAsync(ct);
        if (running.Count == 0) return;
        await using var cmd = db.CreateCommand(
            "SELECT room_name FROM livekit_rooms WHERE status = 'ended' AND room_name = ANY(@names);");
        cmd.Parameters.AddWithValue("names", running.ToArray());
        var ended = new List<string>();
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct)) ended.Add(reader.GetString(0));
        }
        foreach (var name in ended) await server.DeleteRoomAsync(name, ct);
    }

    public async Task CloseStaleSeatsAsync(CancellationToken ct)
    {
        // Time is not added: nothing is known about the seat after its last report.
        var close = $"""
            SET is_connected = FALSE, last_left_at = last_joined_at
            WHERE is_connected AND updated_at < now() - interval '{StaleSeconds} seconds';
            """;
        await using var cmd = db.CreateCommand(
            $"UPDATE livekit_room_participants {close} UPDATE livekit_room_guests {close}");
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
