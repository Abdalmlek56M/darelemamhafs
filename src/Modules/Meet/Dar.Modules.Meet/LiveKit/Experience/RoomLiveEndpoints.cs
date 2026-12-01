using System.Security.Claims;

namespace Dar.Modules.Meet.LiveKit;

public sealed record ChatMessageRequest(string? Id, string? Text);
public sealed record ChatCommandRequest(string? Name);

/// <summary>
/// What people do inside a running meeting: read the shared state, chat, and the host's
/// controls. Open to accounts and admitted guests; every route checks the seat itself.
/// </summary>
public static class RoomLiveEndpoints
{
    public const int MaxChatLength = 500;

    public static RouteGroupBuilder MapLiveRoomGroup(this IEndpointRouteBuilder app) =>
        app.MapGroup("/api/v1/rooms/{inviteCode}/live")
            .WithTags("livekit-live")
            .AllowAnonymous()
            .RequireRateLimiting(LiveKitGuestRateLimits.Live);

    public static IEndpointRouteBuilder MapRoomLiveEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapLiveRoomGroup();

        group.MapGet("/state", async Task<IResult> (
            string inviteCode, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, RoomStateRepository states, LiveUserRateLimits limits, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!limits.TryReadState(caller.Identity)) return LiveUserRateLimits.Refused();
            var current = await states.GetAsync(caller.Room.Id, ct);
            return Results.Ok(new { version = current.Version, state = current.State });
        });

        group.MapPost("/state", async Task<IResult> (
            string inviteCode, RoomStateChange change, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, RoomHostActions actions, LiveUserRateLimits limits, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!limits.TryWriteState(caller.Identity)) return LiveUserRateLimits.Refused();
            if (!caller.IsHost) return RoomCallerResolver.HostOnly();
            if (RoomStateRules.Validate(change) is { } problem) return Results.BadRequest(new { message = problem });
            var updated = await actions.ChangeAsync(caller.Room, change, ct);
            return Results.Ok(new { version = updated.Version, state = updated.State });
        });

        group.MapPost("/chat", async Task<IResult> (
            string inviteCode, ChatMessageRequest request, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, RoomStateRepository states, RoomBroadcaster broadcaster,
            LiveUserRateLimits limits, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!limits.TryChat(caller.Identity)) return LiveUserRateLimits.Refused();
            var text = request.Text?.Trim() ?? string.Empty;
            if (text.Length is 0 or > MaxChatLength || request.Id is not { Length: > 0 and <= 64 })
                return Results.BadRequest(new { message = "الرسالة فارغة أو أطول من المسموح." });
            if (!caller.IsHost && (await states.GetAsync(caller.Room.Id, ct)).State.Chat.Locked)
                return Results.Json(new { message = "المحادثة مغلقة من المضيف." }, statusCode: StatusCodes.Status403Forbidden);

            // The sender is named by the server, so nobody can write under another name.
            await broadcaster.SendAsync(caller.Room, new
            {
                type = "chat",
                id = request.Id,
                senderIdentity = caller.Identity,
                senderName = caller.Seat.DisplayName,
                text,
                sentAt = DateTimeOffset.UtcNow,
            }, ct);
            return Results.Ok(new { ok = true });
        });

        group.MapPost("/command", async Task<IResult> (
            string inviteCode, ChatCommandRequest request, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, RoomHostActions actions, LiveUserRateLimits limits, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!limits.TryCommand(caller.Identity)) return LiveUserRateLimits.Refused();
            if (RoomCommands.Find(request.Name) is not { } command)
                return Results.NotFound(new { message = "أمر غير معروف." });
            if (command.HostOnly && !caller.IsHost) return RoomCallerResolver.HostOnly();
            await command.Run(actions, caller, ct);
            return Results.Ok(new { ok = true });
        });

        return app;
    }
}
