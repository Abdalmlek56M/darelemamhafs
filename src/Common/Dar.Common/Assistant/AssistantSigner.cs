using System.Security.Cryptography;
using System.Text;

namespace Dar.Common.Assistant;

/// <summary>ADR-0011: HMAC-SHA256 signature the school assistant verifies on every server-to-server call.
/// Signed text: timestamp, nonce, method, path and the SHA-256 hex of the body, one per line.</summary>
public static class AssistantSigner
{
    public const int MinSecretLength = 32;

    public static string Sign(string secret, string timestamp, string nonce, string method, string path, byte[] body)
    {
        var bodyHash = Convert.ToHexStringLower(SHA256.HashData(body));
        var text = string.Join('\n', timestamp, nonce, method, path, bodyHash);
        return Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(text)));
    }

    public static string NewNonce() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16));
}
