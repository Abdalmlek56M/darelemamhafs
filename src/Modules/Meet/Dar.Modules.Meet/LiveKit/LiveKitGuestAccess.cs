namespace Dar.Modules.Meet.LiveKit;

/// <summary>What a guest may do in a room that is open to guests.</summary>
public sealed class LiveKitGuestAccess(
    LiveKitOptions options,
    LiveKitTokenService tokens,
    LiveKitRoomRepository rooms,
    LiveKitGuestRepository guests,
    LiveKitParticipantRepository seats)
{
    private const int MaxKeyLength = 128;

    public bool Enabled => options.IsConfigured;

    /// <summary>One answer for "no such room" and "not open to guests", so codes cannot be probed.</summary>
    public static IResult Closed() => Results.NotFound(new { message = "هذه الغرفة غير متاحة للضيوف." });

    public async Task<LiveKitRoomRecord?> FindRoomAsync(string inviteCode, CancellationToken ct)
    {
        var room = await rooms.GetRoomByInviteCodeAsync(inviteCode, ct);
        return room is { GuestAccess: true, IsChildren: false } ? room : null;
    }

    public async Task<ParticipantStateRecord?> FindSeatAsync(LiveKitRoomRecord room, HttpRequest http, CancellationToken ct) =>
        ReadKeyHash(http) is { } hash ? await guests.FindByKeyAsync(room.Id, hash, ct) : null;

    public async Task<IResult> EnterAsync(LiveKitRoomRecord room, string? rawName, HttpContext context, CancellationToken ct)
    {
        if (!Enabled) return LiveKitRoomEndpoints.MeetingsDisabled();
        if (room.Status != "open") return Ended();
        if (LiveKitGuestPolicy.CleanName(rawName) is not { } name)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["name"] = ["اكتب اسمك (من حرفين إلى أربعين حرفًا)."] });

        var key = LiveKitGuestPolicy.NewDeviceKey();
        var address = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        var (result, _) = await guests.EnterAsync(
            room.Id, name, LiveKitGuestPolicy.HashDeviceKey(key),
            LiveKitGuestPolicy.HashNetwork(address, options.ApiSecret), ct);
        return result switch
        {
            GuestEntry.Banned => Results.Json(new { message = "لا يمكنك دخول هذه الغرفة." }, statusCode: StatusCodes.Status403Forbidden),
            GuestEntry.Crowded => Results.Json(new { message = "طلبات الدخول كثيرة الآن. حاول بعد قليل." }, statusCode: StatusCodes.Status429TooManyRequests),
            _ => Results.Ok(new { guestKey = key }),
        };
    }

    public async Task<IResult> RequestTokenAsync(LiveKitRoomRecord room, HttpRequest http, CancellationToken ct)
    {
        if (!Enabled) return LiveKitRoomEndpoints.MeetingsDisabled();
        if (room.Status != "open") return Ended();
        var seat = ReadKeyHash(http) is { } hash ? await guests.RequestAsync(room.Id, hash, ct) : null;
        if (seat is null) return UnknownGuest();
        if (seat.AdmissionStatus != "admitted") return Results.Ok(LiveKitGuestResponses.NotAdmitted(room, seat));

        var sources = LiveKitRoomPolicy.ResolvePublishSources(
            isHost: false, room.IsChildren, room.AllowStudentScreenshare, seat.MutedByHost, seat.SpeakAllowed, isGuest: true);
        var token = tokens.MintParticipantToken(
            room.RoomName, seat.UserId.ToString(), seat.DisplayName, isHost: false, sources, isGuest: true);
        return Results.Ok(LiveKitGuestResponses.Admitted(room, seat, token, options.Url));
    }

    public async Task<IResult> RecordAttendanceAsync(LiveKitRoomRecord room, string kind, HttpRequest http, CancellationToken ct)
    {
        var normalized = kind.Trim().ToLowerInvariant();
        if (!LiveKitAttendanceEndpoints.AllowedKinds.Contains(normalized))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["kind"] = ["نوع حدث الحضور غير صحيح."] });
        var seat = await FindSeatAsync(room, http, ct);
        if (seat is null) return UnknownGuest();
        var seconds = await seats.RecordAttendanceEventAsync(room.Id, seat.UserId, normalized, ct);
        return Results.Ok(new { ok = true, attendedSeconds = seconds });
    }

    private static string? ReadKeyHash(HttpRequest http)
    {
        var key = http.Headers[LiveKitGuestEndpoints.KeyHeader].ToString();
        return key.Length is > 0 and <= MaxKeyLength ? LiveKitGuestPolicy.HashDeviceKey(key) : null;
    }

    private static IResult Ended() => Results.Conflict(new { message = "تم إنهاء هذا الاجتماع." });

    private static IResult UnknownGuest() =>
        Results.Json(new { message = "انتهى طلب دخولك. اكتب اسمك من جديد." }, statusCode: StatusCodes.Status401Unauthorized);
}
