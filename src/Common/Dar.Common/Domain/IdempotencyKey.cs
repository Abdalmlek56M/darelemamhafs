using Microsoft.AspNetCore.Http;

namespace Dar.Common.Domain;

/// <summary>
/// The optional Idempotency-Key header of a money write. A repeat of the same key returns the row the first request created
/// instead of a second one (the unique partial indexes live in migration 033). A blank or over-long key counts as no key.
/// </summary>
public static class IdempotencyKey
{
    public const string HeaderName = "Idempotency-Key";
    public const int MaxLength = 128;

    public static string? Read(HttpRequest request) =>
        request.Headers.TryGetValue(HeaderName, out var values) ? Normalize(values.ToString()) : null;

    /// <summary>The trimmed key, or null when it is blank or longer than <see cref="MaxLength"/>.</summary>
    public static string? Normalize(string? raw)
    {
        var key = (raw ?? string.Empty).Trim();
        return key.Length is > 0 and <= MaxLength ? key : null;
    }
}
