using System.Security.Claims;

namespace Dar.Modules.Meet.LiveKit.Recording;

public sealed record RecordingModeRequest(string? Mode);

/// <summary>
/// What a person inside a meeting sees and does about recording: the current mode, the
/// acknowledgement of the notice, and (for the administration and supervisors) changing the mode.
/// </summary>
public static class RecordingLiveEndpoints
{
    public static IEndpointRouteBuilder MapRecordingLiveEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapLiveRoomGroup();

        group.MapGet("/recording", async Task<IResult> (
            string inviteCode, ClaimsPrincipal principal, HttpRequest http, RoomCallerResolver callers,
            RecordingRepository recordings, RecordingModeService modes, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            var mode = await recordings.GetRoomModeAsync(caller.Room.Id, ct);
            var consents = await recordings.GetConsentsAsync(caller.Room.Id, ct);
            consents.TryGetValue(caller.Identity.ToString(), out var acknowledged);
            return Results.Ok(new
            {
                enabled = modes.Enabled,
                mode,
                // The host chose the recording, so only others are asked to acknowledge it.
                needsAcknowledgement = RecordingModes.Records(mode) && !caller.IsHost
                    && !RecordingPlanner.ConsentCovers(acknowledged, mode),
                canConfigure = caller.IsHost && RecordingPlanner.MayConfigure(principal),
            });
        });

        group.MapPost("/recording/ack", async Task<IResult> (
            string inviteCode, ClaimsPrincipal principal, HttpRequest http, RoomCallerResolver callers,
            RecordingRepository recordings, RecordingCoordinator coordinator, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            var mode = await recordings.GetRoomModeAsync(caller.Room.Id, ct);
            if (!RecordingModes.Records(mode)) return Results.Ok(new { ok = true, mode });
            await recordings.SaveConsentAsync(caller.Room.Id, caller.Identity, mode, ct);
            // What this person already published is recorded from now on.
            await coordinator.ReconcileAsync(caller.Room.Id, ct);
            return Results.Ok(new { ok = true, mode });
        });

        group.MapPut("/recording", async Task<IResult> (
            string inviteCode, RecordingModeRequest request, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, RecordingModeService modes, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!caller.IsHost || !RecordingPlanner.MayConfigure(principal))
                return Results.Json(new { message = "تحديد وضع التسجيل متاح للإدارة والمشرفين فقط." }, statusCode: StatusCodes.Status403Forbidden);
            if (RecordingModes.Normalize(request.Mode) is not { } mode)
                return Results.BadRequest(new { message = "وضع التسجيل غير صحيح." });
            if (!modes.Enabled && mode != RecordingModes.None)
                return Results.Json(new { message = "التسجيل غير مفعّل على الخادم." }, statusCode: StatusCodes.Status409Conflict);
            await modes.ChangeAsync(caller.Room, mode, ct);
            return Results.Ok(new { ok = true, mode });
        });

        return app;
    }
}
