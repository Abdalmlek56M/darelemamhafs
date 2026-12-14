using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>
/// Receives LiveKit's webhooks. Every request must be signed by our own LiveKit server (see
/// <see cref="LiveKitWebhookVerifier"/>); an event only makes the coordinator look at the room
/// again, so a replayed or reordered one cannot start a recording the room does not allow.
/// </summary>
public static class RecordingWebhookEndpoint
{
    public const string Path = "/api/v1/livekit/webhook";
    private const int MaxBodyBytes = 256 * 1024;

    public static IEndpointRouteBuilder MapRecordingWebhook(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/v1/livekit/webhook", async Task<IResult> (
            HttpRequest http, LiveKitOptions options, IOptions<RecordingOptions> recording,
            RecordingCoordinator coordinator, RecordingRepository repo, CancellationToken ct) =>
        {
            if (!options.IsConfigured || !recording.Value.Enabled) return Results.NotFound();
            // Refuse an unsigned request before reading a body of any size.
            if (string.IsNullOrWhiteSpace(http.Headers.Authorization.ToString())) return Results.Unauthorized();
            if (http.ContentLength is > MaxBodyBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);

            using var buffer = new MemoryStream();
            var chunk = new byte[8192];
            int read;
            while ((read = await http.Body.ReadAsync(chunk, ct)) > 0)
            {
                if (buffer.Length + read > MaxBodyBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
                buffer.Write(chunk, 0, read);
            }
            var body = buffer.ToArray();

            if (!LiveKitWebhookVerifier.Verify(http.Headers.Authorization.ToString(), body, options.ApiKey, options.ApiSecret, DateTimeOffset.UtcNow))
                return Results.Unauthorized();
            if (LiveKitWebhookEvent.Parse(System.Text.Encoding.UTF8.GetString(body)) is not { } webhook)
                return Results.BadRequest();

            if (webhook.Egress is { } egress)
            {
                await repo.ApplyEgressAsync(egress, ct);
                if (await repo.FindRoomIdByEgressAsync(egress.EgressId, ct) is { } roomId)
                    await coordinator.ReconcileAsync(roomId, ct);
            }
            else if (webhook.RoomName.Length > 0)
            {
                await coordinator.ReconcileByNameAsync(webhook.RoomName, ct);
            }
            return Results.Ok();
        }).AllowAnonymous().WithMetadata(new RequestSizeLimitAttribute(MaxBodyBytes));
        return app;
    }
}
