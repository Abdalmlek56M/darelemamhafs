using System.Security.Claims;

namespace Dar.Modules.Meet.LiveKit.Recording;

public sealed record RecordingModeRequest(string? Mode = null, bool? Paused = null, string? Action = null);

/// <summary>
/// What a person inside a meeting sees and does about recording: the current mode and pause state,
/// acknowledgement of the notice, and (for the room host) start / pause / resume / stop controls.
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
            var (mode, paused) = await recordings.GetRoomRecordingAsync(caller.Room.Id, ct);
            var consents = await recordings.GetConsentsAsync(caller.Room.Id, ct);
            consents.TryGetValue(caller.Identity.ToString(), out var acknowledged);
            return Results.Ok(new
            {
                enabled = modes.Enabled,
                mode,
                paused,
                status = RecordingModes.StatusOf(mode, paused),
                // The host chose the recording, so only others are asked to acknowledge it.
                needsAcknowledgement = RecordingModes.Records(mode) && !caller.IsHost
                    && !RecordingPlanner.ConsentCovers(acknowledged, mode),
                canConfigure = RecordingPlanner.MayControlLive(caller.IsHost),
            });
        });

        group.MapPost("/recording/ack", async Task<IResult> (
            string inviteCode, ClaimsPrincipal principal, HttpRequest http, RoomCallerResolver callers,
            RecordingRepository recordings, RecordingCoordinator coordinator, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            var (mode, paused) = await recordings.GetRoomRecordingAsync(caller.Room.Id, ct);
            if (!RecordingModes.Records(mode)) return Results.Ok(new { ok = true, mode, paused, status = RecordingModes.StatusOf(mode, paused) });
            await recordings.SaveConsentAsync(caller.Room.Id, caller.Identity, mode, ct);
            // What this person already published is recorded from now on.
            await coordinator.ReconcileAsync(caller.Room.Id, ct);
            return Results.Ok(new { ok = true, mode, paused, status = RecordingModes.StatusOf(mode, paused) });
        });

        group.MapPut("/recording", async Task<IResult> (
            string inviteCode, RecordingModeRequest request, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, RecordingRepository recordings, RecordingModeService modes, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!RecordingPlanner.MayControlLive(caller.IsHost))
                return Results.Json(new { message = "التحكم في التسجيل متاح للمضيف فقط." }, statusCode: StatusCodes.Status403Forbidden);

            var (currentMode, currentPaused) = await recordings.GetRoomRecordingAsync(caller.Room.Id, ct);
            var action = request.Action?.Trim().ToLowerInvariant();

            string nextMode;
            bool nextPaused;
            string effectiveAction;

            switch (action)
            {
                case "pause":
                    if (!RecordingModes.Records(currentMode))
                        return Results.BadRequest(new { message = "لا يوجد تسجيل نشط لإيقافه مؤقتًا." });
                    nextMode = currentMode;
                    nextPaused = true;
                    effectiveAction = "pause";
                    break;
                case "resume":
                    if (!RecordingModes.Records(currentMode))
                        return Results.BadRequest(new { message = "لا يوجد تسجيل متوقف مؤقتًا لاستئنافه." });
                    nextMode = currentMode;
                    nextPaused = false;
                    effectiveAction = "resume";
                    break;
                case "stop":
                    nextMode = RecordingModes.None;
                    nextPaused = false;
                    effectiveAction = "stop";
                    break;
                case "start":
                    var chosen = request.Mode is not null
                        ? RecordingModes.Normalize(request.Mode)
                        : (RecordingModes.Records(currentMode) ? currentMode : RecordingModes.Voice);
                    if (chosen is null || chosen == RecordingModes.None)
                        return Results.BadRequest(new { message = "اختر وضع تسجيل صحيح (صوت أو صوت وشاشة)." });
                    nextMode = chosen;
                    nextPaused = false;
                    effectiveAction = "start";
                    break;
                default:
                    if (request.Mode is not null)
                    {
                        if (RecordingModes.Normalize(request.Mode) is not { } normalized)
                            return Results.BadRequest(new { message = "وضع التسجيل غير صحيح." });
                        nextMode = normalized;
                        nextPaused = RecordingModes.Records(nextMode) && (request.Paused ?? false);
                        effectiveAction = !RecordingModes.Records(nextMode) ? "stop" : nextPaused ? "pause" : "start";
                    }
                    else if (request.Paused is { } wantPaused)
                    {
                        if (!RecordingModes.Records(currentMode))
                            return Results.BadRequest(new { message = "لا يوجد تسجيل نشط للتحكم به." });
                        nextMode = currentMode;
                        nextPaused = wantPaused;
                        effectiveAction = wantPaused ? "pause" : "resume";
                    }
                    else
                    {
                        return Results.BadRequest(new { message = "حدد وضع التسجيل أو الإجراء المطلوب." });
                    }
                    break;
            }

            if (!modes.Enabled && nextMode != RecordingModes.None)
                return Results.Json(new { message = "التسجيل غير مفعّل على الخادم." }, statusCode: StatusCodes.Status409Conflict);

            if (nextMode != currentMode || nextPaused != currentPaused)
                await modes.ChangeAsync(caller.Room, nextMode, nextPaused, effectiveAction, ct);

            return Results.Ok(new
            {
                ok = true,
                mode = nextMode,
                paused = nextPaused,
                status = RecordingModes.StatusOf(nextMode, nextPaused),
            });
        });

        return app;
    }
}
