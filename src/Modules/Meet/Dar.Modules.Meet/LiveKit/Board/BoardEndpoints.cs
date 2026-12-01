using System.Security.Claims;
using System.Text;

namespace Dar.Modules.Meet.LiveKit;

public sealed record ClearLayerRequest(string? Layer);

/// <summary>
/// Saving and reading the drawing. Permissions are checked here, so a modified page cannot
/// change what everyone else is given.
/// </summary>
public static class BoardEndpoints
{
    public static IEndpointRouteBuilder MapBoardEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapLiveRoomGroup();

        group.MapGet("/board", async Task<IResult> (
            string inviteCode, long? since, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, BoardRepository board, LiveUserRateLimits limits, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!limits.TryReadBoard(caller.Identity)) return LiveUserRateLimits.Refused();
            return Results.Ok(await board.ReadSinceAsync(caller.Room.Id, since ?? 0, ct));
        });

        group.MapPost("/board", async Task<IResult> (
            string inviteCode, BoardOperationsRequest request, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, BoardRepository board, RoomBroadcaster broadcaster,
            LiveUserRateLimits limits, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!limits.TryWriteBoard(caller.Identity)) return LiveUserRateLimits.Refused();
            if (BoardRules.Validate(request.Ops) is { } problem) return Results.BadRequest(new { message = problem });
            var result = await board.ApplyAsync(caller, request.Ops!, ct);
            if (result.Changes is not { } changes) return Refused(result.Refusal!.Value);
            await AnnounceAsync(broadcaster, caller.Room, changes, ct);
            return Results.Ok(new { rev = changes.Rev });
        });

        group.MapPost("/board/clear", async Task<IResult> (
            string inviteCode, ClearLayerRequest request, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, BoardRepository board, RoomBroadcaster broadcaster, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!caller.IsHost) return RoomCallerResolver.HostOnly();
            var layer = request.Layer ?? BoardRules.BoardLayer;
            if (!BoardRules.IsLayer(layer)) return Results.BadRequest(new { message = "الطبقة غير صحيحة." });
            var changes = await board.ClearAsync(caller.Room.Id, layer, ct);
            await AnnounceAsync(broadcaster, caller.Room, changes, ct);
            return Results.Ok(new { rev = changes.Rev });
        });

        return app;
    }

    /// <summary>Small batches travel with the message; for large ones clients fetch what they miss.</summary>
    private static Task AnnounceAsync(
        RoomBroadcaster broadcaster, LiveKitRoomRecord room, BoardChanges changes, CancellationToken ct)
    {
        var size = changes.Objects.Sum(item => Encoding.UTF8.GetByteCount(item.Data.GetRawText()) + 200);
        object message = size <= RoomBroadcaster.MaxMessageBytes
            ? new { type = "board", rev = changes.Rev, objects = changes.Objects }
            : new { type = "board", rev = changes.Rev };
        return broadcaster.SendAsync(room, message, ct);
    }

    private static IResult Refused(BoardRefusal refusal) => refusal switch
    {
        BoardRefusal.NotYours => Deny("يمكنك تعديل ما رسمته أنت فقط."),
        BoardRefusal.NotAllowed => Deny("المضيف لم يسمح لك بهذا على السبورة."),
        BoardRefusal.Removed => Deny("هذا العنصر محذوف، والمضيف وحده يستطيع استرجاعه."),
        BoardRefusal.MissingImage => Results.BadRequest(new { message = "الصورة غير موجودة." }),
        _ => Results.Conflict(new { message = "السبورة ممتلئة. امسح بعض العناصر أولًا." }),
    };

    private static IResult Deny(string message) =>
        Results.Json(new { message }, statusCode: StatusCodes.Status403Forbidden);
}
