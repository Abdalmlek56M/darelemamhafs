using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>One published track as LiveKit reports it, with the person who publishes it.</summary>
public sealed record LiveTrackInfo(
    string Sid, string Identity, string ParticipantName, string Source, string Kind, bool Muted)
{
    /// <summary>Every track of every participant in a ListParticipants reply.</summary>
    public static IReadOnlyList<LiveTrackInfo> ParseParticipants(string json)
    {
        using var document = JsonDocument.Parse(json);
        if (!document.RootElement.TryGetProperty("participants", out var participants)) return [];
        var tracks = new List<LiveTrackInfo>();
        foreach (var participant in participants.EnumerateArray())
        {
            var identity = LiveKitJson.Text(participant, "identity", "identity");
            var name = LiveKitJson.Text(participant, "name", "name");
            if (LiveKitJson.Field(participant, "tracks", "tracks") is not { ValueKind: JsonValueKind.Array } list) continue;
            tracks.AddRange(list.EnumerateArray().Select(track => Parse(track, identity, name)));
        }
        return tracks;
    }

    public static LiveTrackInfo Parse(JsonElement track, string identity, string participantName) => new(
        LiveKitJson.Text(track, "sid", "sid"),
        identity,
        participantName,
        LiveKitJson.Source(track),
        LiveKitJson.TrackKind(track),
        LiveKitJson.Flag(track, "muted", "muted"));
}
