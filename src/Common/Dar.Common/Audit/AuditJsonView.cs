using System.Text.Json;

namespace Dar.Common.Audit;

/// <summary>
/// How a stored audit or snapshot document is shown: secrets hidden by <see cref="AuditRedaction"/>,
/// and money fields blanked for readers without finance.read.
/// </summary>
public static class AuditJsonView
{
    /// <summary>The cleaned document as JSON, or null when the column is empty.</summary>
    public static JsonElement? ForReader(string? storedJson, bool financeVisible)
    {
        var clean = AuditRedaction.Sanitize(storedJson);
        if (financeVisible || string.IsNullOrWhiteSpace(clean)) return Parse(clean);
        return Parse(AuditRedaction.WithoutFinancialFields(clean));
    }

    private static JsonElement? Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.Clone();
    }
}
