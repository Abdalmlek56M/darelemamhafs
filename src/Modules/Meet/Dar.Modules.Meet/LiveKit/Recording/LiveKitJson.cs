using System.Globalization;
using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>
/// Reads LiveKit's protobuf-JSON replies and webhook bodies. Field names may be camelCase or
/// snake_case, 64-bit numbers arrive as strings, and an enum may be a name or a number, so each
/// reader accepts all of them. A value left out is the protobuf default.
/// </summary>
public static class LiveKitJson
{
    public static JsonElement? Field(JsonElement owner, string camel, string snake)
    {
        if (owner.ValueKind != JsonValueKind.Object) return null;
        if (owner.TryGetProperty(camel, out var value) || owner.TryGetProperty(snake, out value)) return value;
        return null;
    }

    public static string Text(JsonElement owner, string camel, string snake) =>
        Field(owner, camel, snake) is { ValueKind: JsonValueKind.String } text ? text.GetString() ?? string.Empty : string.Empty;

    public static long Number(JsonElement owner, string camel, string snake) =>
        Field(owner, camel, snake) switch
        {
            { ValueKind: JsonValueKind.Number } n => n.TryGetInt64(out var v) ? v : (long)n.GetDouble(),
            { ValueKind: JsonValueKind.String } s when long.TryParse(s.GetString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var v) => v,
            _ => 0,
        };

    public static bool Flag(JsonElement owner, string camel, string snake) =>
        Field(owner, camel, snake) is { ValueKind: JsonValueKind.True };

    /// <summary>A track source as the lower-case name this module uses; unknown or missing is "unknown".</summary>
    public static string Source(JsonElement track)
    {
        var raw = Field(track, "source", "source");
        return raw switch
        {
            { ValueKind: JsonValueKind.String } name => name.GetString()?.Trim().ToLowerInvariant() switch
            {
                "camera" => TrackSources.Camera,
                "microphone" => TrackSources.Microphone,
                "screen_share" => TrackSources.ScreenShare,
                "screen_share_audio" => TrackSources.ScreenShareAudio,
                _ => "unknown",
            },
            { ValueKind: JsonValueKind.Number } number => number.GetInt32() switch
            {
                1 => TrackSources.Camera,
                2 => TrackSources.Microphone,
                3 => TrackSources.ScreenShare,
                4 => TrackSources.ScreenShareAudio,
                _ => "unknown",
            },
            _ => "unknown",
        };
    }

    /// <summary>"audio" or "video"; a track whose type is left out is audio, the protobuf default.</summary>
    public static string TrackKind(JsonElement track) => Field(track, "type", "type") switch
    {
        { ValueKind: JsonValueKind.String } name => string.Equals(name.GetString(), "VIDEO", StringComparison.OrdinalIgnoreCase) ? "video" : "audio",
        { ValueKind: JsonValueKind.Number } number => number.GetInt32() == 1 ? "video" : "audio",
        _ => "audio",
    };

    /// <summary>Unix nanoseconds (what LiveKit reports) as a time; null for zero or missing.</summary>
    public static DateTimeOffset? FromUnixNanos(long nanos) =>
        nanos <= 0 ? null : DateTimeOffset.FromUnixTimeMilliseconds(nanos / 1_000_000);
}
