namespace DarEltahfeez.Api;

/// <summary>Legacy name for the one permission catalog that lives in Dar.Common.</summary>
public static class AppPermissions
{
    public static readonly (string Code, string NameAr)[] All = Dar.Common.Domain.PermissionCodes.All;

    public static bool IsKnown(string? code) => Dar.Common.Domain.PermissionCodes.IsKnown(code);
}

/// <summary>Legacy name for the one password hash in Dar.Common.</summary>
public static class Passwords
{
    public static string Hash(string password) => Dar.Common.Security.PasswordHash.Hash(password);

    public static bool Verify(string password, string stored) => Dar.Common.Security.PasswordHash.Verify(password, stored);
}
