using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Dar.Common.Assistant;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Api.Features.Assistant;

/// <summary>Shared HMAC-SHA256 request verification, bounded body reading, and parameter helpers
/// for all /api/v1/assistant/service/* endpoints.</summary>
internal static class AssistantServiceAuth
{
    private const int SkewSeconds = 60;
    internal const int MaxBodyBytes = 64 * 1024;
    private static readonly ConcurrentDictionary<string, long> Nonces = new();

    internal static async Task<(bool Ok, byte[] Bytes)> ReadLimitedAsync(Stream stream, int maxBytes, CancellationToken ct)
    {
        using var ms = new MemoryStream();
        var buf = new byte[8192];
        int read;
        while ((read = await stream.ReadAsync(buf, ct)) > 0)
        {
            if (ms.Length + read > maxBytes) return (false, []);
            ms.Write(buf, 0, read);
        }
        return (true, ms.ToArray());
    }

    internal static async Task<(bool Ok, JsonElement Body, IResult? Error)> VerifySignedAsync(HttpContext http, IConfiguration config, string path, CancellationToken ct)
    {
        var secret = config["Assistant:Secret"] ?? "";
        if (secret.Length < AssistantSigner.MinSecretLength)
            return (false, default, Results.StatusCode(StatusCodes.Status404NotFound));

        var ts = http.Request.Headers["X-Dar-Ts"].ToString();
        var nonce = http.Request.Headers["X-Dar-Nonce"].ToString();
        var sig = http.Request.Headers["X-Dar-Sig"].ToString();
        if (!long.TryParse(ts, NumberStyles.None, CultureInfo.InvariantCulture, out var tsSec)
            || nonce.Length is < 16 or > 64 || sig.Length != 64)
            return (false, default, Results.StatusCode(StatusCodes.Status401Unauthorized));

        var nowSec = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (Math.Abs(nowSec - tsSec) > SkewSeconds)
            return (false, default, Results.StatusCode(StatusCodes.Status401Unauthorized));

        if (http.Request.ContentLength is > MaxBodyBytes)
            return (false, default, Results.StatusCode(StatusCodes.Status413PayloadTooLarge));
        var (fit, raw) = await ReadLimitedAsync(http.Request.Body, MaxBodyBytes, ct);
        if (!fit)
            return (false, default, Results.StatusCode(StatusCodes.Status413PayloadTooLarge));

        var expected = AssistantSigner.Sign(secret, ts, nonce, "POST", path, raw);
        var expBytes = Encoding.ASCII.GetBytes(expected);
        var gotBytes = Encoding.ASCII.GetBytes(sig.ToLowerInvariant());
        if (expBytes.Length != gotBytes.Length || !CryptographicOperations.FixedTimeEquals(expBytes, gotBytes))
            return (false, default, Results.StatusCode(StatusCodes.Status401Unauthorized));

        foreach (var kv in Nonces)
            if (nowSec - kv.Value > SkewSeconds * 2) Nonces.TryRemove(kv.Key, out _);
        if (!Nonces.TryAdd(nonce, nowSec))
            return (false, default, Results.StatusCode(StatusCodes.Status401Unauthorized));

        try
        {
            using var doc = raw.Length == 0 ? JsonDocument.Parse("{}") : JsonDocument.Parse(raw);
            return (true, doc.RootElement.Clone(), null);
        }
        catch
        {
            return (false, default, Results.StatusCode(StatusCodes.Status400BadRequest));
        }
    }

    internal static string? Str(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()?.Trim() : null;

    internal static decimal? Dec(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var d) ? d : null;

    internal static DateOnly ParseMonth(string? raw)
    {
        if (!string.IsNullOrWhiteSpace(raw) && raw.Length >= 7
            && int.TryParse(raw[..4], out var y) && int.TryParse(raw[5..7], out var m) && m is >= 1 and <= 12)
            return new DateOnly(y, m, 1);
        var cairo = CairoTime.Today();
        return new DateOnly(cairo.Year, cairo.Month, 1);
    }

    internal static string EscapeLike(string value) =>
        value.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    internal static string Code(string prefix) =>
        $"{prefix}-{DateTime.UtcNow:yyMMdd}-{Convert.ToHexString(RandomNumberGenerator.GetBytes(3))}";

    internal static string ApproverOf(JsonElement body)
    {
        var raw = Str(body, "approvedBy");
        if (string.IsNullOrWhiteSpace(raw)) return "مساعد الدار (موافقة إدارية)";
        return $"مساعد الدار (موافقة: {raw[..Math.Min(raw.Length, 80)]})";
    }

    internal static async Task<Guid> ResolveReviewerIdAsync(NpgsqlConnection conn, NpgsqlTransaction? tx, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("""
            SELECT u.id FROM app_users u
            JOIN user_permissions up ON up.user_id = u.id
            WHERE u.is_active = TRUE AND up.permission_code = 'users.manage'
            ORDER BY u.created_at ASC LIMIT 1
            """, conn, tx);
        var found = await cmd.ExecuteScalarAsync(ct);
        return found is Guid id ? id : Guid.Empty;
    }
}
