namespace Dar.Modules.Meet.LiveKit;

public sealed record GuestJoinRequest(string? Name);

/// <summary>
/// The anonymous side of a room opened to guests. After joining, a guest proves who they are
/// with the device key in a header (never in the address). Every route is rate limited.
/// </summary>
public static class LiveKitGuestEndpoints
{
    public const string KeyHeader = "X-Guest-Key";

    public static IEndpointRouteBuilder MapLiveKitGuestEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/rooms/{inviteCode}/guest").WithTags("livekit-guests").AllowAnonymous();

        group.MapGet("", async Task<IResult> (
            string inviteCode, HttpRequest http, LiveKitGuestAccess access, CancellationToken ct) =>
        {
            var room = await access.FindRoomAsync(inviteCode, ct);
            if (room is null) return LiveKitGuestAccess.Closed();
            var seat = await access.FindSeatAsync(room, http, ct);
            return Results.Ok(LiveKitGuestResponses.Meta(room, seat, access.Enabled));
        }).RequireRateLimiting(LiveKitGuestRateLimits.Poll);

        group.MapPost("/join", async Task<IResult> (
            string inviteCode, GuestJoinRequest request, HttpContext context,
            LiveKitGuestAccess access, CancellationToken ct) =>
        {
            var room = await access.FindRoomAsync(inviteCode, ct);
            if (room is null) return LiveKitGuestAccess.Closed();
            return await access.EnterAsync(room, request.Name, context, ct);
        }).RequireRateLimiting(LiveKitGuestRateLimits.Join);

        group.MapPost("/token", async Task<IResult> (
            string inviteCode, HttpRequest http, LiveKitGuestAccess access, CancellationToken ct) =>
        {
            var room = await access.FindRoomAsync(inviteCode, ct);
            if (room is null) return LiveKitGuestAccess.Closed();
            return await access.RequestTokenAsync(room, http, ct);
        }).RequireRateLimiting(LiveKitGuestRateLimits.Poll);

        group.MapPost("/attendance/{kind}", async Task<IResult> (
            string inviteCode, string kind, HttpRequest http, LiveKitGuestAccess access, CancellationToken ct) =>
        {
            var room = await access.FindRoomAsync(inviteCode, ct);
            if (room is null) return LiveKitGuestAccess.Closed();
            return await access.RecordAttendanceAsync(room, kind, http, ct);
        }).RequireRateLimiting(LiveKitGuestRateLimits.Poll);

        return app;
    }
}
