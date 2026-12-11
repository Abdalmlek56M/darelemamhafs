using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>One finished file as reported by Egress.</summary>
public sealed record EgressFile(string Path, long SizeBytes, long DurationMs, DateTimeOffset? StartedAt, DateTimeOffset? EndedAt);

/// <summary>What Egress says about one egress job (a start reply, a list entry, or a webhook).</summary>
public sealed record EgressInfo(
    string EgressId, string RoomName, string Status, string Error, DateTimeOffset? StartedAt,
    DateTimeOffset? EndedAt, IReadOnlyList<EgressFile> Files)
{
    public bool IsActive => Status is "EGRESS_STARTING" or "EGRESS_ACTIVE" or "EGRESS_ENDING";
    public bool IsComplete => Status == "EGRESS_COMPLETE";
    public bool IsFailed => Status is "EGRESS_FAILED" or "EGRESS_ABORTED" or "EGRESS_LIMIT_REACHED";

    public static EgressInfo Parse(JsonElement info)
    {
        var files = new List<EgressFile>();
        if (LiveKitJson.Field(info, "fileResults", "file_results") is { ValueKind: JsonValueKind.Array } results)
            files.AddRange(results.EnumerateArray().Select(ParseFile));
        // Older servers report a single file in "file".
        else if (LiveKitJson.Field(info, "file", "file") is { ValueKind: JsonValueKind.Object } single)
            files.Add(ParseFile(single));

        return new EgressInfo(
            LiveKitJson.Text(info, "egressId", "egress_id"),
            LiveKitJson.Text(info, "roomName", "room_name"),
            StatusName(info),
            LiveKitJson.Text(info, "error", "error"),
            LiveKitJson.FromUnixNanos(LiveKitJson.Number(info, "startedAt", "started_at")),
            LiveKitJson.FromUnixNanos(LiveKitJson.Number(info, "endedAt", "ended_at")),
            files);
    }

    public static IReadOnlyList<EgressInfo> ParseList(string json)
    {
        using var document = JsonDocument.Parse(json);
        return LiveKitJson.Field(document.RootElement, "items", "items") is { ValueKind: JsonValueKind.Array } items
            ? [.. items.EnumerateArray().Select(Parse)]
            : [];
    }

    private static EgressFile ParseFile(JsonElement file) => new(
        LiveKitJson.Text(file, "filename", "filename"),
        LiveKitJson.Number(file, "size", "size"),
        LiveKitJson.Number(file, "duration", "duration") / 1_000_000,
        LiveKitJson.FromUnixNanos(LiveKitJson.Number(file, "startedAt", "started_at")),
        LiveKitJson.FromUnixNanos(LiveKitJson.Number(file, "endedAt", "ended_at")));

    private static string StatusName(JsonElement info) => LiveKitJson.Field(info, "status", "status") switch
    {
        { ValueKind: JsonValueKind.String } name => name.GetString() ?? string.Empty,
        { ValueKind: JsonValueKind.Number } number => number.GetInt32() switch
        {
            0 => "EGRESS_STARTING",
            1 => "EGRESS_ACTIVE",
            2 => "EGRESS_ENDING",
            3 => "EGRESS_COMPLETE",
            4 => "EGRESS_FAILED",
            5 => "EGRESS_ABORTED",
            6 => "EGRESS_LIMIT_REACHED",
            _ => string.Empty,
        },
        // A status left out is the protobuf default, EGRESS_STARTING.
        _ => "EGRESS_STARTING",
    };
}
