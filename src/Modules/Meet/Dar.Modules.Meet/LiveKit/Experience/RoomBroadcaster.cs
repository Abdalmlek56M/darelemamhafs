using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>
/// Tells everyone connected what changed. Messages sent this way come from the server, so clients
/// can trust them; a client that misses one reads the state again when it (re)connects.
/// </summary>
public sealed class RoomBroadcaster(LiveKitServerClient server)
{
    /// <summary>LiveKit drops reliable data packets much larger than this.</summary>
    public const int MaxMessageBytes = 12_000;

    public Task StateAsync(LiveKitRoomRecord room, VersionedRoomState state, CancellationToken ct) =>
        server.UpdateRoomMetadataAsync(
            room.RoomName,
            JsonSerializer.Serialize(new { version = state.Version, state = state.State }, RoomState.Json),
            ct);

    public Task SendAsync(LiveKitRoomRecord room, object message, CancellationToken ct) =>
        server.SendDataAsync(room.RoomName, JsonSerializer.SerializeToUtf8Bytes(message, RoomState.Json), ct);
}
