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
        await repo.SetRoomRecordingAsync(room.Id, mode, paused: false, ct);
        await actions.ApplyAsync(room, state => state with { Recording = mode, RecordingPaused = false }, ct);
    }

    public Task ChangeAsync(LiveKitRoomRecord room, string mode, CancellationToken ct) =>
        ChangeAsync(room, mode, paused: false, action: RecordingModes.Records(mode) ? "start" : "stop", ct);

    public async Task ChangeAsync(LiveKitRoomRecord room, string mode, bool paused, string action, CancellationToken ct)
    {
        var effectivePaused = RecordingModes.Records(mode) && paused;
        await repo.SetRoomRecordingAsync(room.Id, mode, effectivePaused, ct);
        await actions.ApplyAsync(room, state => state with { Recording = mode, RecordingPaused = effectivePaused }, ct);
        await broadcaster.SendAsync(room, new
        {
            type = "recording",
            mode,
            paused = effectivePaused,
            status = RecordingModes.StatusOf(mode, effectivePaused),
            action,
        }, ct);
        // Lowering/pausing/stopping must take effect immediately, not at the next sweep.
        await coordinator.ReconcileAsync(room.Id, ct);
    }
}
