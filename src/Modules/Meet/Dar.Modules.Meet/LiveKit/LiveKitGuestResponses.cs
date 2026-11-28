namespace Dar.Modules.Meet.LiveKit;

/// <summary>The guest versions of the room replies: the same shapes, without internal ids.</summary>
public static class LiveKitGuestResponses
{
    public static object Room(LiveKitRoomRecord r) => new
    {
        id = Guid.Empty,
        roomName = r.RoomName,
        inviteCode = r.InviteCode,
        invitePath = $"/room/{r.InviteCode}",
        circleId = Guid.Empty,
        circleName = r.CircleName,
        isChildren = false,
        sessionId = (Guid?)null,
        title = r.Title,
        accessMode = r.AccessMode,
        guestAccess = true,
        waitingRoomEnabled = true,
        allowStudentScreenshare = false,
        onlyHostCanUnmute = false,
        status = r.Status,
        createdAt = r.CreatedAt,
    };

    /// <param name="seat">Null until this browser has asked to enter.</param>
    public static object Meta(LiveKitRoomRecord room, ParticipantStateRecord? seat, bool enabled) => new
    {
        enabled,
        room = Room(room),
        role = "participant",
        known = seat is not null,
        admissionStatus = seat?.AdmissionStatus ?? "pending",
        mutedByHost = seat?.MutedByHost ?? false,
        removed = seat?.Removed ?? false,
        speakAllowed = seat?.SpeakAllowed ?? false,
    };

    public static object NotAdmitted(LiveKitRoomRecord room, ParticipantStateRecord seat) => new
    {
        admitted = false,
        admissionStatus = seat.AdmissionStatus,
        removed = seat.Removed,
        role = "participant",
        room = Room(room),
    };

    public static object Admitted(LiveKitRoomRecord room, ParticipantStateRecord seat, string token, string url) => new
    {
        admitted = true,
        admissionStatus = "admitted",
        token,
        url,
        roomName = room.RoomName,
        role = "participant",
        onlyHostCanUnmute = false,
        allowStudentScreenshare = false,
        mutedByHost = seat.MutedByHost,
        speakAllowed = seat.SpeakAllowed,
        room = Room(room),
    };
}
