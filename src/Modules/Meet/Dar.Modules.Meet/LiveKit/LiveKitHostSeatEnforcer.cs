namespace Dar.Modules.Meet.LiveKit;

/// <summary>
/// The sweep for host seats (N-SEC-02): the seat sweep skips hosts, so without this a supervisor
/// restricted after joining, or an account locked or disabled, would stay host until the room ends.
/// </summary>
public sealed class LiveKitHostSeatEnforcer(LiveKitHostSeatRepository seats, LiveKitServerClient server)
{
    public async Task SweepAsync(CancellationToken ct)
    {
        foreach (var seat in await seats.ListAsync(ct))
        {
            if (HostSeatJudge.StillHost(seat.Facts)) continue;
            await seats.DemoteAsync(seat.RoomId, seat.UserId, ct);
            await server.RemoveParticipantAsync(seat.RoomName, seat.UserId.ToString(), ct);
        }
    }
}
