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
    /// <summary>How long after its end a meeting's room keeps being closed: tokens expire well within it.</summary>
    public const int EndedWindowMinutes = 30;

    public async Task SweepAsync(CancellationToken ct)
    {
        await CloseStaleSeatsAsync(ct);
        await DeleteEndedRoomsAsync(ct);
    }

    /// <summary>
    /// LiveKit creates a room again when someone connects with a token that has not expired, so a
    /// recently ended meeting's room is deleted on every pass, which disconnects whoever returned.
    /// Asking to delete a room that is not running costs nothing; listing rooms is not used
    /// because a newly recreated one can take many seconds to appear in the list.
    /// </summary>
    public async Task DeleteEndedRoomsAsync(CancellationToken ct)
    {
        await using var cmd = db.CreateCommand($"""
            SELECT room_name FROM livekit_rooms
            WHERE status = 'ended' AND ended_at > now() - interval '{EndedWindowMinutes} minutes';
            """);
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
