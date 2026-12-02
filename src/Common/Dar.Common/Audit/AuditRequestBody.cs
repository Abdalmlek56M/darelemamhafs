using Microsoft.AspNetCore.Http;
using System.Text.Json;

namespace Dar.Common.Audit;

/// <summary>Reading helpers for the audit middleware: the JSON request body (kept readable for the endpoint) and ids in a JSON answer.</summary>
internal static class AuditRequestBody
{
    private const int MaxRequestBytes = 65536;
    public const int MaxResponseBytes = 1_000_000;

    /// <summary>The body text for small JSON requests, or null. The stream is rewound for the endpoint.</summary>
    public static async Task<string?> ReadJsonAsync(HttpRequest request, CancellationToken ct)
    {
        if (request.ContentLength is > MaxRequestBytes ||
            request.ContentType?.Contains("application/json", StringComparison.OrdinalIgnoreCase) != true) return null;
        request.EnableBuffering();
        request.Body.Position = 0;
        using var reader = new StreamReader(request.Body, leaveOpen: true);
        var body = await reader.ReadToEndAsync(ct);
        request.Body.Position = 0;
        return string.IsNullOrWhiteSpace(body) ? null : body;
    }

    /// <summary>Reads a Guid property of a JSON object; "circle.id" reads it one level down. Anything else is null.</summary>
    public static Guid? TryReadGuid(string text, string property)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        try
        {
            using var document = JsonDocument.Parse(text);
            var node = document.RootElement;
            foreach (var step in property.Split('.'))
                if (node.ValueKind != JsonValueKind.Object || !node.TryGetProperty(step, out node)) return null;
            return node.ValueKind == JsonValueKind.String && Guid.TryParse(node.GetString(), out var id) ? id : null;
        }
        catch (JsonException) { return null; }
    }
}
