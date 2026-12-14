using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>A webhook event LiveKit sent, reduced to what recording needs.</summary>
public sealed record LiveKitWebhookEvent(string Event, string RoomName, LiveTrackInfo? Track, EgressInfo? Egress)
{
    public static LiveKitWebhookEvent? Parse(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            var name = LiveKitJson.Text(root, "event", "event");
            if (name.Length == 0) return null;

            var room = LiveKitJson.Field(root, "room", "room") is { ValueKind: JsonValueKind.Object } r
                ? LiveKitJson.Text(r, "name", "name") : string.Empty;
            var participant = LiveKitJson.Field(root, "participant", "participant");
            LiveTrackInfo? track = null;
            if (LiveKitJson.Field(root, "track", "track") is { ValueKind: JsonValueKind.Object } t)
            {
                var identity = participant is { } p ? LiveKitJson.Text(p, "identity", "identity") : string.Empty;
                var display = participant is { } q ? LiveKitJson.Text(q, "name", "name") : string.Empty;
                track = LiveTrackInfo.Parse(t, identity, display);
            }

            EgressInfo? egress = null;
            if (LiveKitJson.Field(root, "egressInfo", "egress_info") is { ValueKind: JsonValueKind.Object } e)
            {
                egress = EgressInfo.Parse(e);
                if (room.Length == 0) room = egress.RoomName;
            }
            return new LiveKitWebhookEvent(name, room, track, egress);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

/// <summary>
/// Checks that a webhook really comes from the LiveKit server we run: the Authorization header is
/// an HS256 token signed with our API secret, and its sha256 claim is the hash of the exact body.
/// Without this anyone could post a fake "track published" and make the server start recordings.
/// </summary>
public static class LiveKitWebhookVerifier
{
    public static bool Verify(string? authorization, byte[] body, string apiKey, string apiSecret, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(authorization) || apiKey.Length == 0 || apiSecret.Length == 0) return false;
        var token = authorization.Trim();
        if (token.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) token = token[7..].Trim();

        var parts = token.Split('.');
        if (parts.Length != 3) return false;
        try
        {
            using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(apiSecret));
            var expected = hmac.ComputeHash(Encoding.UTF8.GetBytes($"{parts[0]}.{parts[1]}"));
            if (!CryptographicOperations.FixedTimeEquals(expected, Base64UrlDecode(parts[2]))) return false;

            using var header = JsonDocument.Parse(Base64UrlDecode(parts[0]));
            if (LiveKitJson.Text(header.RootElement, "alg", "alg") != "HS256") return false;

            using var claims = JsonDocument.Parse(Base64UrlDecode(parts[1]));
            var root = claims.RootElement;
            if (LiveKitJson.Text(root, "iss", "iss") != apiKey) return false;
            var expires = LiveKitJson.Number(root, "exp", "exp");
            if (expires <= 0 || expires < now.ToUnixTimeSeconds()) return false;

            var claimed = LiveKitJson.Text(root, "sha256", "sha256");
            return claimed.Length > 0 && HashMatches(claimed, SHA256.HashData(body));
        }
        catch (Exception ex) when (ex is FormatException or JsonException or ArgumentException)
        {
            return false;
        }
    }

    /// <summary>LiveKit sends the hash as standard base64; hex and base64url are accepted as well.</summary>
    private static bool HashMatches(string claimed, byte[] actual)
    {
        var candidates = new List<byte[]>();
        if (TryDecode(() => Convert.FromBase64String(claimed), out var std)) candidates.Add(std);
        if (TryDecode(() => Base64UrlDecode(claimed), out var url)) candidates.Add(url);
        if (claimed.Length == 64 && TryDecode(() => Convert.FromHexString(claimed), out var hex)) candidates.Add(hex);
        return candidates.Any(candidate => candidate.Length == actual.Length
            && CryptographicOperations.FixedTimeEquals(candidate, actual));
    }

    private static bool TryDecode(Func<byte[]> decode, out byte[] bytes)
    {
        try { bytes = decode(); return true; }
        catch (FormatException) { bytes = []; return false; }
    }

    private static byte[] Base64UrlDecode(string value)
    {
        var padded = value.Replace('-', '+').Replace('_', '/');
        padded = padded.PadRight(padded.Length + (4 - padded.Length % 4) % 4, '=');
        return Convert.FromBase64String(padded);
    }
}
