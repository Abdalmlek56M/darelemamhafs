using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>One connected participant as LiveKit reports them.</summary>
public sealed record LiveParticipantInfo(string Identity, bool CanPublish, IReadOnlyList<string> Sources)
{
    /// <summary>Reads a RoomService ListParticipants reply (either JSON field naming style).</summary>
    public static IReadOnlyList<LiveParticipantInfo> ParseList(string json)
    {
        using var document = JsonDocument.Parse(json);
        if (!document.RootElement.TryGetProperty("participants", out var participants)) return [];
        return [.. participants.EnumerateArray().Select(Parse)];
    }

    /// <summary>Reads a RoomService ListRooms reply.</summary>
    public static IReadOnlyList<string> ParseRoomNames(string json)
    {
        using var document = JsonDocument.Parse(json);
        if (!document.RootElement.TryGetProperty("rooms", out var rooms)) return [];
        return [.. rooms.EnumerateArray().Select(room => room.GetProperty("name").GetString() ?? string.Empty)];
    }

    private static LiveParticipantInfo Parse(JsonElement item)
    {
        var identity = item.GetProperty("identity").GetString() ?? string.Empty;
        // A reply without permissions is treated as unrestricted so it gets checked.
        if (!item.TryGetProperty("permission", out var permission))
            return new LiveParticipantInfo(identity, true, []);
        var canPublish = Field(permission, "canPublish", "can_publish") is { ValueKind: JsonValueKind.True };
        var sources = Field(permission, "canPublishSources", "can_publish_sources") is { ValueKind: JsonValueKind.Array } list
            ? list.EnumerateArray().Select(source => source.ToString().ToLowerInvariant()).ToArray()
            : [];
        return new LiveParticipantInfo(identity, canPublish, sources);
    }

    private static JsonElement? Field(JsonElement owner, string camel, string snake) =>
        owner.TryGetProperty(camel, out var value) || owner.TryGetProperty(snake, out value) ? value : null;
}
