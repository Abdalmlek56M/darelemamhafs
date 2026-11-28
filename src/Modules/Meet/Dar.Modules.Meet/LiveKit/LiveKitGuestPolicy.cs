using System.Security.Cryptography;
using System.Text;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Rules for people who join by link without an account.</summary>
public static class LiveKitGuestPolicy
{
    public const int MinNameLength = 2;
    public const int MaxNameLength = 40;
    /// <summary>More requests than this waiting at once means the link is being flooded.</summary>
    public const int MaxWaitingGuests = 20;

    /// <summary>Collapses spaces and drops invisible characters; null when no usable name remains.</summary>
    public static string? CleanName(string? raw)
    {
        // Control and format characters (including text direction overrides) can disguise a name.
        var visible = new string((raw ?? string.Empty)
            .Where(c => !char.IsControl(c) && char.GetUnicodeCategory(c) != System.Globalization.UnicodeCategory.Format)
            .ToArray());
        var name = string.Join(' ', visible.Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return name.Length is >= MinNameLength and <= MaxNameLength && name.Any(char.IsLetter) ? name : null;
    }

    public static string NewDeviceKey() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));

    public static string HashDeviceKey(string key) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key)));

    /// <summary>Keyed with a server secret so the stored value cannot be turned back into an address.</summary>
    public static string HashNetwork(string address, string secret) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(address)));
}
