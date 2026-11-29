using System.Security.Claims;

namespace Dar.Modules.Meet.LiveKit;

public sealed record CircleRoomSettingsRequest(string? RoomMode, bool? ListedOnHome);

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
            CircleRoomRepository circles, CancellationToken ct) =>
        {
            if (await HostedCircleAsync(circleId, principal, rooms, ct) is not { } circle) return Refused();
            return Results.Ok(ToDto(await circles.GetSettingsAsync(circle.Id, ct), principal));
        }).RequireAuthorization();

        group.MapPut("/circle/{circleId:guid}/settings", async Task<IResult> (
            Guid circleId, CircleRoomSettingsRequest request, ClaimsPrincipal principal,
            LiveKitRoomRepository rooms, CircleRoomRepository circles, CancellationToken ct) =>
        {
            if (await HostedCircleAsync(circleId, principal, rooms, ct) is not { } circle) return Refused();
            var current = await circles.GetSettingsAsync(circle.Id, ct);
            var mode = request.RoomMode ?? current.RoomMode;
            if (mode is not (CircleRoomSettings.Open or CircleRoomSettings.Scheduled))
                return Results.BadRequest(new { message = "نوع الغرفة غير صحيح." });
            var listed = request.ListedOnHome ?? current.ListedOnHome;
            if (listed != current.ListedOnHome && !MayList(principal))
                return Results.Json(new { message = "إظهار الغرف في الصفحة الرئيسية متاح للإدارة فقط." }, statusCode: StatusCodes.Status403Forbidden);

            var next = new CircleRoomSettings(mode, listed);
            await circles.SaveSettingsAsync(circle.Id, next, LiveKitRoomEndpoints.ReadCaller(principal).UserId, ct);
            return Results.Ok(ToDto(next, principal));
        }).RequireAuthorization();

        group.MapGet("/live", async Task<IResult> (
            ClaimsPrincipal principal, CircleRoomRepository circles, CancellationToken ct) =>
        {
            var teacherId = LiveKitRoomEndpoints.ReadCaller(principal).TeacherId;
            var hosted = (await circles.ListLiveAsync(null, ct))
                .Where(room => LiveKitRoomPolicy.IsHostUser(principal, room.TeacherId, teacherId));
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
            CircleRoomRepository circles, CancellationToken ct) =>
        {
            if (!options.IsConfigured) return Results.Ok(new { rooms = Array.Empty<object>() });
            var (userId, teacherId) = LiveKitRoomEndpoints.ReadCaller(principal);
            var signedIn = principal.Identity?.IsAuthenticated == true;
            var list = new List<object>();
            foreach (var room in await circles.ListLiveAsync(null, ct, listedOnly: true))
            {
                var mayEnter = signedIn
                    ? room.AccessMode == "public"
                        || LiveKitRoomPolicy.IsHostUser(principal, room.TeacherId, teacherId)
                        || await rooms.IsCircleMemberAsync(userId, room.CircleId, ct)
                    : room.GuestAccess;
                // The invitation code is given only to someone who may use it.
                list.Add(new
                {
                    title = room.Title,
                    circleName = room.CircleName,
                    participants = room.Connected,
                    canEnter = mayEnter,
                    joinPath = mayEnter ? $"/room/{room.InviteCode}" : null,
                });
            }
            return Results.Ok(new { rooms = list });
        }).AllowAnonymous().RequireRateLimiting(LiveKitGuestRateLimits.Home);

        return app;
    }

    private static bool MayList(ClaimsPrincipal principal) => LiveKitRoomPolicy.IsAdminHost(principal);

    private static object ToDto(CircleRoomSettings settings, ClaimsPrincipal principal) => new
    {
        roomMode = settings.RoomMode,
        listedOnHome = settings.ListedOnHome,
        canChangeListing = MayList(principal),
    };

    private static async Task<CircleMeta?> HostedCircleAsync(
        Guid circleId, ClaimsPrincipal principal, LiveKitRoomRepository rooms, CancellationToken ct)
    {
        var circle = await rooms.GetCircleAsync(circleId, ct);
        var teacherId = LiveKitRoomEndpoints.ReadCaller(principal).TeacherId;
        return circle is not null && LiveKitRoomPolicy.IsHostUser(principal, circle.TeacherId, teacherId) ? circle : null;
    }

    private static IResult Refused() =>
        Results.Json(new { message = "لا تملك صلاحية إعداد غرفة هذه الحلقة." }, statusCode: StatusCodes.Status403Forbidden);
}
