using Microsoft.Extensions.Options;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>
/// Changes what a meeting records and tells everyone. The room's mode lives in the database; the
/// shared room state carries it to the people inside so the indicator and the notice follow it.
/// </summary>
public sealed class RecordingModeService(
    RecordingRepository repo,
    RoomHostActions actions,
    RoomBroadcaster broadcaster,
    RecordingCoordinator coordinator,
    IOptions<RecordingOptions> options)
{
    public bool Enabled => options.Value.Enabled;

    /// <summary>The mode a new room starts with: an explicit choice, else the circle's, else the server default.</summary>
    public async Task<string> InitialModeAsync(Guid circleId, string? requested, CancellationToken ct)
    {
        if (!Enabled) return RecordingModes.None;
        if (RecordingModes.Normalize(requested) is { } chosen) return chosen;
        var circle = RecordingModes.Normalize(await repo.GetCircleModeAsync(circleId, ct));
        return circle is not null && circle != RecordingModes.None ? circle : options.Value.EffectiveDefaultMode;
    }

    /// <summary>Applies the mode to a room that was just created, before anyone is inside.</summary>
    public async Task ApplyToNewRoomAsync(LiveKitRoomRecord room, string mode, CancellationToken ct)
    {
        if (mode == RecordingModes.None) return;
        await repo.SetRoomModeAsync(room.Id, mode, ct);
        await actions.ApplyAsync(room, state => state with { Recording = mode }, ct);
    }

    public async Task ChangeAsync(LiveKitRoomRecord room, string mode, CancellationToken ct)
    {
        await repo.SetRoomModeAsync(room.Id, mode, ct);
        await actions.ApplyAsync(room, state => state with { Recording = mode }, ct);
        await broadcaster.SendAsync(room, new { type = "recording", mode }, ct);
        // Lowering the mode must stop what is no longer allowed now, not at the next sweep.
        await coordinator.ReconcileAsync(room.Id, ct);
    }
}
