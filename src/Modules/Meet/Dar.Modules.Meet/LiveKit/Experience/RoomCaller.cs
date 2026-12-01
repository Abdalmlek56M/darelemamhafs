using System.Security.Claims;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Someone who is inside a room right now, with an account or as a guest.</summary>
public sealed record RoomCaller(LiveKitRoomRecord Room, ParticipantStateRecord Seat, bool IsHost)
{
    public Guid Identity => Seat.UserId;

    public SeatPermissions PermissionsIn(RoomState state) => SeatPermissions.Resolve(
        state, Identity.ToString(), IsHost, Seat.IsGuest, Room.IsChildren, Room.AllowStudentScreenshare);
}

/// <summary>Either the caller, or the response that refuses them.</summary>
public sealed record RoomCallerResult(RoomCaller? Caller, IResult? Refusal);

/// <summary>
/// Identifies who is calling a live-room route: an admitted account seat, or an admitted guest
/// proving itself with its device key. Everything a participant does goes through here.
/// </summary>
public sealed class RoomCallerResolver(
    LiveKitRoomRepository rooms,
    LiveKitParticipantRepository seats,
    LiveKitGuestAccess guests,
    RoomHostAuthority hosts)
{
    public async Task<RoomCallerResult> ResolveAsync(
        string inviteCode, ClaimsPrincipal principal, HttpRequest http, CancellationToken ct)
    {
        var userId = LiveKitRoomEndpoints.ReadCaller(principal).UserId;
        var signedIn = principal.Identity?.IsAuthenticated == true && userId != Guid.Empty;
        var room = signedIn
            ? await rooms.GetRoomByInviteCodeAsync(inviteCode, ct)
            : await guests.FindRoomAsync(inviteCode, ct);
        if (room is null) return Refuse("الغرفة غير موجودة.", StatusCodes.Status404NotFound);
        if (room.Status != "open") return Refuse("تم إنهاء هذا الاجتماع.", StatusCodes.Status409Conflict);

        var seat = signedIn
            ? await seats.GetParticipantAsync(room.Id, userId, ct)
            : await guests.FindSeatAsync(room, http, ct);
        var isHost = signedIn && await hosts.IsHostAsync(principal, room.CircleId, room.CircleTeacherId, ct);
        if (seat is null || (!isHost && seat.AdmissionStatus != "admitted"))
            return Refuse("لست داخل هذا الاجتماع.", StatusCodes.Status403Forbidden);
        return new RoomCallerResult(new RoomCaller(room, seat, isHost), null);
    }

    public static IResult HostOnly() => Results.Json(
        new { message = "هذا الإجراء متاح للمضيف فقط." }, statusCode: StatusCodes.Status403Forbidden);

    private static RoomCallerResult Refuse(string message, int status) =>
        new(null, Results.Json(new { message }, statusCode: status));
}
