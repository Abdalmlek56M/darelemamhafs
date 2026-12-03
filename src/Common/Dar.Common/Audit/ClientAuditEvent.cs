using System.Text;
using System.Text.Json;

namespace Dar.Common.Audit;

/// <summary>
/// N-SEC-13: the browser may report only a fixed set of events (export, report, reset) with a fixed
/// set of plain values. Anything else is refused (long text is cut to 300 characters), and every saved row is marked as coming from the client.
/// </summary>
public static class ClientAuditEvent
{
    public const int MaxStringLength = 300;
    private const int MaxFields = 20;

    private static readonly HashSet<string> EntityTypes = new(StringComparer.Ordinal)
    {
        "data-export", "data-reset", "report", "teacher", "student", "circle"
    };

    private static readonly HashSet<string> DetailFields = new(StringComparer.Ordinal)
    {
        "kind", "month", "audience", "circleCount", "targetLabel", "teacherId", "studentId", "mode", "scope",
        "entityId", "resetType", "targetId", "movedCount", "failedCount", "backupId", "completedAt"
    };

    public static bool IsAllowedEntityType(string? entityType) => entityType is not null && EntityTypes.Contains(entityType);

    /// <summary>Returns the cleaned details JSON (with <c>source</c>=client), or null when the details are not acceptable.</summary>
    public static string? TryClean(JsonElement? details)
    {
        if (details is null || details.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined) return Build([]);
        if (details.Value.ValueKind != JsonValueKind.Object) return null;
        var kept = new List<(string Name, JsonElement Value)>();
        foreach (var property in details.Value.EnumerateObject())
        {
            if (!DetailFields.Contains(property.Name) || kept.Count >= MaxFields) return null;
            if (kept.Any(item => item.Name == property.Name)) return null;
            if (property.Value.ValueKind is JsonValueKind.Object or JsonValueKind.Array) return null;
            kept.Add((property.Name, property.Value));
        }
        return Build(kept);
    }

    /// <summary>A long label (for example many circle names in one report) is cut, never a reason to lose the audit row.</summary>
    private static string Shorten(string text)
    {
        if (text.Length <= MaxStringLength) return text;
        var length = char.IsHighSurrogate(text[MaxStringLength - 1]) ? MaxStringLength - 1 : MaxStringLength;
        return text[..length];
    }

    private static string Build(List<(string Name, JsonElement Value)> kept)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            writer.WriteStartObject();
            foreach (var (name, value) in kept)
            {
                writer.WritePropertyName(name);
                if (value.ValueKind == JsonValueKind.String) writer.WriteStringValue(Shorten(value.GetString() ?? string.Empty));
                else value.WriteTo(writer);
            }
            writer.WriteString("source", "client");
            writer.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.ToArray());
    }
}
