using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>The Twirp bodies for starting one-track recordings. Pure, so the wire shapes are tested.</summary>
public static class EgressRequests
{
    /// <summary>The raw file for one track, with no re-encoding of video.</summary>
    public static object ForTrack(string api, string roomName, string trackSid, string kind, string filepath) =>
        api == RecordingOptions.EgressApiStart
            ? StartEgress(roomName, trackSid, kind, filepath)
            : new { roomName, trackId = trackSid, file = new { filepath } };

    private static object StartEgress(string roomName, string trackSid, string kind, string filepath)
    {
        object media = kind == "video"
            ? new { videoTrackId = trackSid }
            : new { audio = new { routes = new[] { new { trackId = trackSid } } } };
        return new
        {
            roomName,
            media,
            preset = "PASSTHROUGH",
            outputs = new[] { new { file = new { filepath } } },
        };
    }

    public static string MethodFor(string api) =>
        api == RecordingOptions.EgressApiStart ? "StartEgress" : "StartTrackEgress";

    /// <summary>
    /// A name for the raw file that cannot escape its directory: only the room name, the person
    /// and the track id, each reduced to letters, digits, dash and underscore.
    /// </summary>
    public static string RawFilePath(
        string egressRoot, string roomName, string identity, string source, string trackSid, string? segmentSuffix = null)
    {
        var basePath = $"{egressRoot.TrimEnd('/')}/{Clean(roomName)}/{Clean(identity)}-{Clean(source)}-{Clean(trackSid)}";
        return string.IsNullOrWhiteSpace(segmentSuffix) ? basePath : $"{basePath}-{Clean(segmentSuffix)}";
    }

    internal static string Clean(string value) =>
        new string([.. value.Select(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' ? c : '_')]);
}

/// <summary>
/// Talks to the Egress side of LiveKit (Twirp). Failures are logged and returned as null, never
/// thrown, so a recording problem cannot take a meeting down.
/// </summary>
public sealed class LiveKitEgressClient(
    IHttpClientFactory httpClientFactory,
    LiveKitOptions options,
    LiveKitTokenService tokens,
    IOptions<RecordingOptions> recording,
    ILogger<LiveKitEgressClient> logger)
{
    public async Task<EgressInfo?> StartTrackAsync(
        string roomName, LiveTrackInfo track, CancellationToken ct, string? segmentSuffix = null)
    {
        var api = recording.Value.EgressApi;
        var path = EgressRequests.RawFilePath(
            recording.Value.EgressRoot, roomName, track.Identity, track.Source, track.Sid, segmentSuffix);
        var reply = await PostAsync(
            EgressRequests.MethodFor(api), roomName,
            EgressRequests.ForTrack(api, roomName, track.Sid, track.Kind, path), ct);
        return reply is null ? null : ParseInfo(reply);
    }

    public async Task<bool> StopAsync(string roomName, string egressId, CancellationToken ct) =>
        await PostAsync("StopEgress", roomName, new { egressId }, ct) is not null;

    public async Task<IReadOnlyList<EgressInfo>?> ListAsync(string roomName, CancellationToken ct)
    {
        var reply = await PostAsync("ListEgress", roomName, new { roomName }, ct);
        return reply is null ? null : EgressInfo.ParseList(reply);
    }

    private static EgressInfo? ParseInfo(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            return EgressInfo.Parse(document.RootElement);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private async Task<string?> PostAsync(string method, string roomName, object body, CancellationToken ct)
    {
        if (!options.IsConfigured || options.ResolveHttpBaseUri() is not { } baseUri) return null;
        try
        {
            var client = httpClientFactory.CreateClient("livekit-server");
            using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(baseUri, $"/twirp/livekit.Egress/{method}"));
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokens.MintRecordingToken(roomName));
            request.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
            using var response = await client.SendAsync(request, ct);
            if (response.IsSuccessStatusCode) return await response.Content.ReadAsStringAsync(ct);
            logger.LogWarning("LiveKit Egress/{Method} returned {StatusCode} for room {RoomName}.", method, (int)response.StatusCode, roomName);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning("LiveKit Egress/{Method} call failed for room {RoomName}: {Message}", method, roomName, ex.Message);
        }
        return null;
    }
}
