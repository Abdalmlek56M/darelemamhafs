using System.Security.Cryptography;
using System.Text;

namespace Dar.Modules.Identity.Infrastructure;

/// <summary>A short stable fingerprint of an e-mail address, so logs can be correlated without storing the address.</summary>
public static class EmailLogId
{
    public static string Of(string? email)
    {
        var normalized = (email ?? string.Empty).Trim().ToLowerInvariant();
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(normalized));
        return "email-" + Convert.ToHexString(hash, 0, 6).ToLowerInvariant();
    }
}
