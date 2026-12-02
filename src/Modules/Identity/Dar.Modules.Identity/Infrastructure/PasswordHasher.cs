using Dar.Common.Security;

namespace Dar.Modules.Identity.Infrastructure;

/// <summary>
/// Hashes compatible with the legacy app_users.password_hash format; the algorithm lives in Dar.Common
/// (PasswordHash) so both hosts share it. Accounts without a password (otp-only) never verify.
/// </summary>
public static class PasswordHasher
{
    public static string Hash(string password) => PasswordHash.Hash(password);

    public static bool Verify(string password, string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored) || stored == "otp-only") return false;
        return PasswordHash.Verify(password, stored);
    }
}
