namespace Dar.Modules.Meet.LiveKit;

/// <summary>Applies a host's change to the shared state and tells the room.</summary>
public sealed class RoomHostActions(
    RoomStateRepository states,
    RoomBroadcaster broadcaster,
    LiveKitSeatEnforcer enforcer)
{
    public async Task<VersionedRoomState> ApplyAsync(
        LiveKitRoomRecord room, Func<RoomState, RoomState> change, CancellationToken ct)
    {
        var updated = await states.UpdateAsync(room.Id, change, ct);
        await broadcaster.StateAsync(room, updated, ct);
        return updated;
    }

    public async Task<VersionedRoomState> ChangeAsync(
        LiveKitRoomRecord room, RoomStateChange change, CancellationToken ct)
    {
        var updated = await ApplyAsync(room, state => RoomStateRules.Apply(state, change), ct);
        // A screen sharing grant changes what LiveKit lets that person publish.
        if (change.Grant is { Permission: "share" } grant && Guid.TryParse(grant.Identity, out var identity))
            await enforcer.PushAsync(room.Id, identity, ct);
        return updated;
    }

    public async Task ClearChatAsync(LiveKitRoomRecord room, string byName, CancellationToken ct)
    {
        var at = DateTimeOffset.UtcNow;
        await ApplyAsync(room, state => state with { Chat = state.Chat with { ClearedAt = at, ClearedBy = byName } }, ct);
        await broadcaster.SendAsync(room, new { type = "chat-cleared", at, by = byName }, ct);
    }
}
