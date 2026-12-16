using System.Security.Claims;
using Dar.Modules.Meet.LiveKit.Recording;

namespace Dar.Modules.Meet.LiveKit;

public sealed record CircleRoomSettingsRequest(string? RoomMode, bool? ListedOnHome, string? RecordingMode = null);

/// <summary>
/// The circle's room rules (host), the staff list of live rooms, and the public home page list.
/// </summary>
public static class CircleRoomEndpoints
{
    public static IEndpointRouteBuilder MapCircleRoomEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/rooms").WithTags("livekit-circles");

        group.MapGet("/circle/{circleId:guid}/settings", async Task<IResult> (
            Guid circleId, ClaimsPrincipal principal, LiveKitRoomRepository rooms,
            CircleRoomRepository circles, RoomHostAuthority hosts, RecordingRepository recordings,
            RecordingModeService recordingModes, CancellationToken ct) =>
        {
            if (await HostedCircleAsync(circleId, principal, rooms, hosts, ct) is not { } circle) return Refused();
            var recordingMode = RecordingModes.Normalize(await recordings.GetCircleModeAsync(circle.Id, ct)) ?? RecordingModes.None;
            return Results.Ok(ToDto(await circles.GetSettingsAsync(circle.Id, ct), principal, circle, recordingMode, recordingModes.Enabled));
        }).RequireAuthorization();

        group.MapPut("/circle/{circleId:guid}/settings", async Task<IResult> (
            Guid circleId, CircleRoomSettingsRequest request, ClaimsPrincipal principal,
            LiveKitRoomRepository rooms, CircleRoomRepository circles, RoomHostAuthority hosts,
            RecordingRepository recordings, RecordingModeService recordingModes, CancellationToken ct) =>
        {
            if (await HostedCircleAsync(circleId, principal, rooms, hosts, ct) is not { } circle) return Refused();
            var recordingMode = RecordingModes.Normalize(await recordings.GetCircleModeAsync(circle.Id, ct)) ?? RecordingModes.None;
            if (request.RecordingMode is not null)
            {
                if (!RecordingPlanner.MayConfigure(principal))
                    return Results.Json(new { message = "تحديد وضع التسجيل متاح للإدارة والمشرفين فقط." }, statusCode: StatusCodes.Status403Forbidden);
                if (RecordingModes.Normalize(request.RecordingMode) is not { } wantedRecording)
                    return Results.BadRequest(new { message = "وضع التسجيل غير صحيح." });
                if (!recordingModes.Enabled && wantedRecording != RecordingModes.None)
                    return Results.Json(new { message = "التسجيل غير مفعّل على الخادم." }, statusCode: StatusCodes.Status409Conflict);
                if (wantedRecording != recordingMode)
                    await recordings.SetCircleModeAsync(circle.Id, wantedRecording, LiveKitRoomEndpoints.ReadCaller(principal).UserId, ct);
                recordingMode = wantedRecording;
            }
            var current = await circles.GetSettingsAsync(circle.Id, ct);
            var mode = request.RoomMode ?? current.RoomMode;
            if (mode is not (CircleRoomSettings.Open or CircleRoomSettings.Scheduled))
                return Results.BadRequest(new { message = "نوع الغرفة غير صحيح." });
            if (circle.IsChildren && request.ListedOnHome == true)
                return Results.BadRequest(new { message = "حلقات الأطفال لا تظهر في الصفحة الرئيسية." });
            if (request.ListedOnHome is { } wanted && wanted != current.ListedOnHome && !MayList(principal))
                return Results.Json(new { message = "إظهار الغرف في الصفحة الرئيسية متاح للإدارة فقط." }, statusCode: StatusCodes.Status403Forbidden);

            var listed = !circle.IsChildren && (request.ListedOnHome ?? current.ListedOnHome);
            var next = new CircleRoomSettings(mode, listed);
            await circles.SaveSettingsAsync(circle.Id, next, LiveKitRoomEndpoints.ReadCaller(principal).UserId, ct);
            return Results.Ok(ToDto(next, principal, circle, recordingMode, recordingModes.Enabled));
        }).RequireAuthorization();

        group.MapGet("/live", async Task<IResult> (
            ClaimsPrincipal principal, CircleRoomRepository circles, RoomHostAuthority hosts, CancellationToken ct) =>
        {
            var rights = await hosts.LoadAsync(principal, ct);
            var hosted = (await circles.ListLiveAsync(null, ct))
                .Where(room => rights.Hosts(room.CircleId, room.TeacherId));
            return Results.Ok(new
            {
                rooms = hosted.Select(room => new
                {
                    title = room.Title,
                    circleId = room.CircleId,
                    circleName = room.CircleName,
                    participants = room.Connected,
                    joinPath = $"/room/{room.InviteCode}",
                }),
            });
        }).RequireAuthorization();

        group.MapGet("/home", async Task<IResult> (
            ClaimsPrincipal principal, LiveKitOptions options, LiveKitRoomRepository rooms,
            CircleRoomRepository circles, RoomHostAuthority hosts, CancellationToken ct) =>
        {
            if (!options.IsConfigured) return Results.Ok(new { rooms = Array.Empty<object>() });
            var userId = LiveKitRoomEndpoints.ReadCaller(principal).UserId;
            var rights = await hosts.LoadAsync(principal, ct);
            var signedIn = principal.Identity?.IsAuthenticated == true;
            var userGender = signedIn ? await circles.GetUserGenderAsync(userId, ct) : null;
            var list = new List<object>();
            foreach (var room in await circles.ListLiveAsync(null, ct, listedOnly: !signedIn))
            {
                bool mayEnter;
                if (signedIn)
                {
                    var isHost = rights.Hosts(room.CircleId, room.TeacherId);
                    var isMember = !isHost && await rooms.IsCircleMemberAsync(userId, room.CircleId, ct);
                    var isPublicListed = room.ListedOnHome && !room.IsChildren;
                    if (!isHost && !isMember && !isPublicListed) continue;
                    // Enforce circle gender segregation: women's circles never appear to men and vice versa (hosts bypass).
                    if (!isHost && !isMember && !string.IsNullOrEmpty(room.AudienceGender) && !string.IsNullOrEmpty(userGender)
                        && !string.Equals(room.AudienceGender, userGender, StringComparison.OrdinalIgnoreCase))
                        continue;
                    mayEnter = isHost || isMember || room.AccessMode == "public";
                }
                else
                {
                    mayEnter = room.GuestAccess;
                }
                // The invitation code is given only to someone who may use it.
                list.Add(new
                {
                    title = room.Title,
                    circleName = room.CircleName,
                    participants = room.Connected,
                    audienceGender = room.AudienceGender,
                    canEnter = mayEnter,
                    joinPath = mayEnter ? $"/room/{room.InviteCode}" : null,
                });
            }
            return Results.Ok(new { rooms = list });
        }).AllowAnonymous().RequireRateLimiting(LiveKitGuestRateLimits.Home);

        return app;
    }

    private static bool MayList(ClaimsPrincipal principal) => LiveKitRoomPolicy.IsAdminHost(principal);

    private static object ToDto(
        CircleRoomSettings settings, ClaimsPrincipal principal, CircleMeta circle, string recordingMode, bool recordingEnabled) => new
    {
        recordingMode,
        recordingEnabled,
        canConfigureRecording = recordingEnabled && RecordingPlanner.MayConfigure(principal),
        roomMode = settings.RoomMode,
        listedOnHome = !circle.IsChildren && settings.ListedOnHome,
        canChangeListing = !circle.IsChildren && MayList(principal),
        isChildren = circle.IsChildren,
    };

    private static async Task<CircleMeta?> HostedCircleAsync(
        Guid circleId, ClaimsPrincipal principal, LiveKitRoomRepository rooms,
        RoomHostAuthority hosts, CancellationToken ct)
    {
        var circle = await rooms.GetCircleAsync(circleId, ct);
        return circle is not null && await hosts.IsHostAsync(principal, circle.Id, circle.TeacherId, ct) ? circle : null;
    }

    private static IResult Refused() =>
        Results.Json(new { message = "لا تملك صلاحية إعداد غرفة هذه الحلقة." }, statusCode: StatusCodes.Status403Forbidden);
}
