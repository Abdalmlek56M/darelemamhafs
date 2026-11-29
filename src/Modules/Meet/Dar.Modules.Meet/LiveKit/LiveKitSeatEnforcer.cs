namespace Dar.Modules.Meet.LiveKit;

/// <summary>What the database currently grants one non-host seat in a room.</summary>
public sealed record RoomSeat(
    Guid RoomId,
    string RoomName,
    Guid Identity,
    string AdmissionStatus,
    string[] AllowedSources);

/// <summary>
/// Makes LiveKit agree with the host's decisions. A join token that is still valid (or one
/// LiveKit refreshed) can reconnect with old permissions, so the server checks who is really
/// connected and removes or restricts them again.
/// </summary>
public sealed class LiveKitSeatEnforcer(LiveKitEnforcementRepository seats, LiveKitServerClient server)
{
    public enum Verdict { Allowed, Remove, Restrict }

    public static Verdict Judge(RoomSeat seat, LiveParticipantInfo live)
    {
        if (seat.AdmissionStatus != "admitted") return Verdict.Remove;
        if (!live.CanPublish) return Verdict.Allowed;
        // For LiveKit an empty source list means every source.
        if (live.Sources.Count == 0) return Verdict.Restrict;
        return live.Sources.All(source => seat.AllowedSources.Contains(source, StringComparer.OrdinalIgnoreCase))
            ? Verdict.Allowed
            : Verdict.Restrict;
    }

    /// <summary>Gives connected people what their seat now allows, after the host changed a rule.</summary>
    public async Task PushAsync(Guid roomId, Guid? identity, CancellationToken ct)
    {
        foreach (var seat in await seats.ListActiveSeatsAsync(roomId, ct))
        {
            if (seat.AdmissionStatus != "admitted" || (identity is { } only && seat.Identity != only)) continue;
            await server.SetPublishSourcesAsync(seat.RoomName, seat.Identity.ToString(), seat.AllowedSources, ct);
        }
    }

    public async Task SweepAsync(CancellationToken ct)
    {
        var active = await seats.ListActiveSeatsAsync(null, ct);
        foreach (var room in active.GroupBy(seat => seat.RoomName, StringComparer.Ordinal))
        {
            var connected = await server.ListParticipantsAsync(room.Key, ct);
            foreach (var live in connected)
            {
                var seat = room.FirstOrDefault(item => item.Identity.ToString() == live.Identity);
                if (seat is not null && Judge(seat, live) != Verdict.Allowed)
                    await ApplyAsync(seat, live, ct);
            }
        }
    }

    private async Task ApplyAsync(RoomSeat stale, LiveParticipantInfo live, CancellationToken ct)
    {
        // Read the seat again: the host may have changed their mind since the list was taken.
        var fresh = (await seats.ListActiveSeatsAsync(stale.RoomId, ct)).FirstOrDefault(s => s.Identity == stale.Identity);
        if (fresh is null) return;
        var verdict = Judge(fresh, live);
        if (verdict == Verdict.Remove)
            await server.RemoveParticipantAsync(fresh.RoomName, live.Identity, ct);
        else if (verdict == Verdict.Restrict)
            await server.SetPublishSourcesAsync(fresh.RoomName, live.Identity, fresh.AllowedSources, ct);
    }
}
