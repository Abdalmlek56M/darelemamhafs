using System.Security.Claims;
using Dar.Modules.Meet.LiveKit.Recording;

namespace Dar.Modules.Meet.LiveKit;

public sealed record OpenRoomRequest(
    Guid CircleId,
    Guid? SessionId = null,
    string? Title = null,
    string? AccessMode = null,
    bool WaitingRoomEnabled = false,
    bool AllowStudentScreenshare = false,
    string? RecordingMode = null);

public static class LiveKitRoomEndpoints
{
    public static IEndpointRouteBuilder MapLiveKitRoomEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/rooms").WithTags("livekit-rooms");

        group.MapGet("/config", (LiveKitOptions options) =>
            Results.Ok(new { enabled = options.IsConfigured }))
            .AllowAnonymous();

        group.MapPost("/open", async Task<IResult> (
            OpenRoomRequest request,
            ClaimsPrincipal principal,
            LiveKitOptions options,
            LiveKitRoomRepository repo,
            CircleRoomRepository circles,
            RoomHostAuthority hosts,
            RecordingModeService recording,
            CancellationToken ct) =>
        {
            if (!options.IsConfigured)
                return MeetingsDisabled();
            // Only the administration and supervisors choose a mode; for anyone else the circle's default applies.
            string? requestedRecording = null;
            if (request.RecordingMode is not null && RecordingPlanner.MayConfigure(principal))
            {
                requestedRecording = RecordingModes.Normalize(request.RecordingMode);
                if (requestedRecording is null)
                    return Results.BadRequest(new { message = "وضع التسجيل غير صحيح." });
                if (!recording.Enabled && requestedRecording != RecordingModes.None)
                    return Results.Json(new { message = "التسجيل غير مفعّل على الخادم." }, statusCode: StatusCodes.Status409Conflict);
            }

            var circle = await repo.GetCircleAsync(request.CircleId, ct);
            if (circle is null)
                return Results.NotFound(new { message = "الحلقة غير موجودة." });

            var userId = ReadCaller(principal).UserId;
            if (!await hosts.IsHostAsync(principal, circle.Id, circle.TeacherId, ct))
                return Results.Json(new { message = "لا تملك صلاحية فتح غرفة لهذه الحلقة." }, statusCode: StatusCodes.Status403Forbidden);

            var sessionId = await repo.FindActiveSessionIdAsync(circle.Id, request.SessionId, ct);
            var existing = await repo.GetOpenRoomByCircleAsync(circle.Id, ct);
            var running = existing is not null && await circles.CountConnectedAsync(existing.Id, ct) > 0;
            if (!running && !await circles.MayStartNowAsync(circle.Id, ct))
                return OutsideSchedule();
            if (existing is not null)
            {
                if (sessionId.HasValue && existing.SessionId is null)
                    await repo.LinkSessionIfUnsetAsync(existing.Id, sessionId.Value, ct);
                var current = await repo.GetRoomByInviteCodeAsync(existing.InviteCode, ct) ?? existing;
                return Results.Ok(ToRoomDto(current));
            }

            var settings = LiveKitRoomPolicy.ResolveSettings(
                circle.IsChildren,
                request.AccessMode,
                request.WaitingRoomEnabled,
                request.AllowStudentScreenshare);

            LiveKitRoomRecord created;
            try
            {
                created = await repo.CreateRoomAsync(circle, sessionId, settings, userId, request.Title, ct);
            }
            catch (Npgsql.PostgresException ex) when (ex.SqlState == Npgsql.PostgresErrorCodes.UniqueViolation)
            {
                var raced = await repo.GetOpenRoomByCircleAsync(circle.Id, ct);
                if (raced is not null) return Results.Ok(ToRoomDto(raced));
                throw;
            }
            var recordingMode = await recording.InitialModeAsync(circle.Id, requestedRecording, ct);
            await recording.ApplyToNewRoomAsync(created, recordingMode, ct);
            created = created with { RecordingMode = recordingMode };
            return Results.Created($"/api/v1/rooms/{created.InviteCode}", ToRoomDto(created));
        }).RequireAuthorization();

        group.MapGet("/circle/{circleId:guid}", async Task<IResult> (
            Guid circleId,
            ClaimsPrincipal principal,
            LiveKitRoomRepository repo,
            RoomHostAuthority hosts,
            CancellationToken ct) =>
        {
            var room = await repo.GetOpenRoomByCircleAsync(circleId, ct);
            if (room is null) return Results.NotFound(new { message = "لا توجد غرفة مفتوحة حاليًا لهذه الحلقة." });
            // The invite code is only handed to the circle's host, its members, or anyone when the room is public.
            var isHost = await hosts.IsHostAsync(principal, room.CircleId, room.CircleTeacherId, ct);
            if (!isHost && room.AccessMode == "private" && !await repo.IsCircleMemberAsync(ReadCaller(principal).UserId, room.CircleId, ct))
                return Results.Json(new { message = "هذه الغرفة خاصة بأعضاء الحلقة المسجلين فقط." }, statusCode: StatusCodes.Status403Forbidden);
            return Results.Ok(ToRoomDto(room));
        }).RequireAuthorization();

        group.MapGet("/{inviteCode}", async Task<IResult> (
            string inviteCode,
            ClaimsPrincipal principal,
            LiveKitOptions options,
            LiveKitRoomRepository repo,
            LiveKitParticipantRepository participants,
            RoomHostAuthority hosts,
            CancellationToken ct) =>
        {
            var room = await repo.GetRoomByInviteCodeAsync(inviteCode, ct);
            if (room is null)
                return Results.NotFound(new { message = "الغرفة غير موجودة." });

            var userId = ReadCaller(principal).UserId;
            var isHost = await hosts.IsHostAsync(principal, room.CircleId, room.CircleTeacherId, ct);
            if (!isHost && room.AccessMode == "private" && !await repo.IsCircleMemberAsync(userId, room.CircleId, ct))
                return Results.Json(new { message = "هذه الغرفة خاصة بأعضاء الحلقة المسجلين فقط." }, statusCode: StatusCodes.Status403Forbidden);
            if (!isHost && room.AccessMode == "public" && !await repo.IsAudienceGenderCompatibleAsync(userId, room.CircleId, ct))
                return Results.Json(new { message = "هذه الحلقة مخصصة لفئة أخرى ولا يمكن الانضمام إليها." }, statusCode: StatusCodes.Status403Forbidden);

            var participant = await participants.GetParticipantAsync(room.Id, userId, ct);
            return Results.Ok(new
            {
                enabled = options.IsConfigured,
                room = ToRoomDto(room),
                role = isHost ? "host" : "participant",
                admissionStatus = participant?.AdmissionStatus ?? (isHost || !room.WaitingRoomEnabled ? "admitted" : "pending"),
                mutedByHost = participant?.MutedByHost ?? false,
                removed = participant?.Removed ?? false,
                speakAllowed = participant?.SpeakAllowed ?? false,
            });
        }).RequireAuthorization();

        group.MapPost("/{inviteCode}/token", async Task<IResult> (
            string inviteCode,
            ClaimsPrincipal principal,
            LiveKitOptions options,
            LiveKitTokenService tokens,
            LiveKitRoomRepository repo,
            LiveKitParticipantRepository participants,
            CircleRoomRepository circles,
            RoomStateRepository states,
            RoomHostAuthority hosts,
            CancellationToken ct) =>
        {
            if (!options.IsConfigured)
                return MeetingsDisabled();

            var room = await repo.GetRoomByInviteCodeAsync(inviteCode, ct);
            if (room is null)
                return Results.NotFound(new { message = "الغرفة غير موجودة." });
            if (room.Status != "open")
                return Results.Conflict(new { message = "تم إنهاء هذا الاجتماع." });

            var userId = ReadCaller(principal).UserId;
            var displayName = principal.FindFirstValue("display_name") ?? principal.Identity?.Name ?? "مشارك";
            var isHost = await hosts.IsHostAsync(principal, room.CircleId, room.CircleTeacherId, ct);
            if (!isHost && room.AccessMode == "private" && !await repo.IsCircleMemberAsync(userId, room.CircleId, ct))
                return Results.Json(new { message = "هذه الغرفة خاصة بأعضاء الحلقة المسجلين فقط." }, statusCode: StatusCodes.Status403Forbidden);
            if (!isHost && room.AccessMode == "public" && !await repo.IsAudienceGenderCompatibleAsync(userId, room.CircleId, ct))
                return Results.Json(new { message = "هذه الحلقة مخصصة لفئة أخرى ولا يمكن الانضمام إليها." }, statusCode: StatusCodes.Status403Forbidden);

            // "Scheduled only" limits starting a meeting; one that is running can still be joined.
            if (await circles.CountConnectedAsync(room.Id, ct) == 0 && !await circles.MayStartNowAsync(room.CircleId, ct))
                return OutsideSchedule();

            var role = isHost ? "host" : "participant";
            var participant = await participants.UpsertParticipantOnTokenRequestAsync(room.Id, userId, role, room.WaitingRoomEnabled, ct);

            // Pending, denied and banned get no media token; the client shows the matching screen.
            if (participant.AdmissionStatus != "admitted")
            {
                return Results.Ok(new
                {
                    admitted = false,
                    admissionStatus = participant.AdmissionStatus,
                    removed = participant.Removed,
                    role,
                    room = ToRoomDto(room),
                });
            }

            var grant = (await states.GetAsync(room.Id, ct)).State.GrantFor(userId.ToString());
            var sources = LiveKitRoomPolicy.ResolvePublishSources(
                isHost, room.IsChildren, room.AllowStudentScreenshare, participant.MutedByHost, participant.SpeakAllowed,
                shareGrant: grant.Share);
            var token = tokens.MintParticipantToken(room.RoomName, userId.ToString(), displayName, isHost, sources);

            return Results.Ok(new
            {
                admitted = true,
                admissionStatus = "admitted",
                token,
                url = options.Url,
                roomName = room.RoomName,
                role,
                onlyHostCanUnmute = room.IsChildren,
                allowStudentScreenshare = !room.IsChildren && room.AllowStudentScreenshare,
                mutedByHost = participant.MutedByHost,
                speakAllowed = participant.SpeakAllowed,
                room = ToRoomDto(room),
            });
        }).RequireAuthorization();

        return app;
    }

    internal static (Guid UserId, Guid? TeacherId) ReadCaller(ClaimsPrincipal principal)
    {
        var userId = Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var uid) ? uid : Guid.Empty;
        var teacherId = Guid.TryParse(principal.FindFirstValue("teacher_id"), out var tid) ? tid : (Guid?)null;
        return (userId, teacherId);
    }

    private static IResult OutsideSchedule() => Results.Json(
        new { message = "هذه الغرفة تفتح في مواعيد الحلقة الأسبوعية فقط. حاول في موعد الحلقة." },
        statusCode: StatusCodes.Status403Forbidden);

    internal static IResult MeetingsDisabled() => Results.Json(
        new { message = "خدمة الاجتماعات غير مفعّلة حاليًا لعدم اكتمال إعدادات LiveKit على الخادم." },
        statusCode: StatusCodes.Status503ServiceUnavailable);

    internal static object ToRoomDto(LiveKitRoomRecord r) => new
    {
        id = r.Id,
        roomName = r.RoomName,
        inviteCode = r.InviteCode,
        invitePath = $"/room/{r.InviteCode}",
        circleId = r.CircleId,
        circleName = r.CircleName,
        isChildren = r.IsChildren,
        sessionId = r.SessionId,
        title = r.Title,
        accessMode = r.AccessMode,
        guestAccess = r.GuestAccess,
        waitingRoomEnabled = r.WaitingRoomEnabled,
        allowStudentScreenshare = r.AllowStudentScreenshare,
        onlyHostCanUnmute = r.IsChildren,
        status = r.Status,
        recordingMode = r.RecordingMode,
        recordingPaused = r.RecordingPaused,
        createdAt = r.CreatedAt,
    };
}
