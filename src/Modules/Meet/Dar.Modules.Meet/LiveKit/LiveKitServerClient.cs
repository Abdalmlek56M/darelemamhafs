using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>
/// Server-to-server LiveKit RoomService Twirp client for host moderation, enforcement and room teardown.
/// Never logs tokens, keys, or secrets.
/// </summary>
public sealed class LiveKitServerClient(
    IHttpClientFactory httpClientFactory,
    LiveKitOptions options,
    LiveKitTokenService tokens,
    ILogger<LiveKitServerClient> logger)
{
    /// <summary>Replaces what a connected participant may publish; LiveKit drops any track no longer allowed.</summary>
    public Task SetPublishSourcesAsync(string roomName, string identity, string[] sources, CancellationToken ct) =>
        PostTwirpAsync("UpdateParticipant", roomName, new
        {
            room = roomName,
            identity,
            permission = new
            {
                canSubscribe = true,
                // An empty source list means "everything" to LiveKit, so it must go with canPublish = false.
                canPublish = sources.Length > 0,
                canPublishSources = sources.Select(source => source.ToUpperInvariant()).ToArray(),
                canPublishData = true,
            },
        }, ct);

    public Task RemoveParticipantAsync(string roomName, string identity, CancellationToken ct) =>
        PostTwirpAsync("RemoveParticipant", roomName, new
        {
            room = roomName,
            identity,
        }, ct);

    /// <summary>Who is connected now; empty when the room does not exist or LiveKit cannot be reached.</summary>
    public async Task<IReadOnlyList<LiveParticipantInfo>> ListParticipantsAsync(string roomName, CancellationToken ct)
    {
        var reply = await PostTwirpAsync("ListParticipants", roomName, new { room = roomName }, ct);
        return reply is null ? [] : LiveParticipantInfo.ParseList(reply);
    }

    public Task DeleteRoomAsync(string roomName, CancellationToken ct) =>
        PostTwirpAsync("DeleteRoom", roomName, new
        {
            room = roomName,
        }, ct);

    public Task SendDataAsync(string roomName, byte[] data, CancellationToken ct) =>
        PostTwirpAsync("SendData", roomName, new
        {
            room = roomName,
            data = Convert.ToBase64String(data),
            kind = "RELIABLE",
        }, ct);

    public Task UpdateRoomMetadataAsync(string roomName, string metadata, CancellationToken ct) =>
        PostTwirpAsync("UpdateRoomMetadata", roomName, new { room = roomName, metadata }, ct);

    /// <summary>The names of every room LiveKit is running now.</summary>
    public async Task<IReadOnlyList<string>> ListRoomNamesAsync(CancellationToken ct)
    {
        var reply = await PostTwirpAsync("ListRooms", string.Empty, new { }, ct);
        return reply is null ? [] : LiveParticipantInfo.ParseRoomNames(reply);
    }

    /// <summary>The reply body on success; null otherwise. Failures are logged, never thrown.</summary>
    private async Task<string?> PostTwirpAsync(string method, string roomName, object body, CancellationToken ct)
    {
        if (!options.IsConfigured) return null;
        var baseUri = options.ResolveHttpBaseUri();
        if (baseUri is null) return null;

        try
        {
            var client = httpClientFactory.CreateClient("livekit-server");
            using var request = new HttpRequestMessage(
                HttpMethod.Post,
                new Uri(baseUri, $"/twirp/livekit.RoomService/{method}"));
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokens.MintServerAdminToken(roomName));
            request.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
            using var response = await client.SendAsync(request, ct);
            if (response.IsSuccessStatusCode) return await response.Content.ReadAsStringAsync(ct);
            // "Not found" only means the person or room is already gone.
            var level = response.StatusCode == HttpStatusCode.NotFound ? LogLevel.Debug : LogLevel.Warning;
            logger.Log(level, "LiveKit RoomService/{Method} returned {StatusCode} for room {RoomName}.", method, (int)response.StatusCode, roomName);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning("LiveKit RoomService/{Method} call failed for room {RoomName}: {Message}", method, roomName, ex.Message);
        }
        return null;
    }
}
