using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Modules.Identity.Domain;
using Dar.Modules.Identity.Features.LegacyAuth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace Dar.Modules.Identity.Infrastructure;

public sealed record UserSessionResponse(
    Guid Id,
    string Username,
    string DisplayName,
    string? Email,
    string[] PermissionCodes,
    Guid? TeacherId,
    bool ProfileCompleted = true);

public static class AuthSession
{
    public const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;

    public static async Task SignInAsync(
        HttpContext httpContext,
        AuthUser user,
        bool persistent,
        CancellationToken ct)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Username),
            new("display_name", user.DisplayName),
            new("session_version", user.SessionVersion.ToString(System.Globalization.CultureInfo.InvariantCulture)),
            new("profile_completed", user.ProfileCompleted ? "true" : "false")
        };

        if (!string.IsNullOrWhiteSpace(user.Email))
            claims.Add(new Claim(ClaimTypes.Email, user.Email));

        if (user.TeacherId is { } teacherId)
            claims.Add(new Claim("teacher_id", teacherId.ToString()));

        claims.AddRange(user.Permissions.Select(code => new Claim("permission", code)));

        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, Scheme));
        var properties = new AuthenticationProperties
        {
            IsPersistent = persistent,
            AllowRefresh = true
        };

        if (persistent)
            properties.ExpiresUtc = DateTimeOffset.UtcNow.AddDays(30);

        await httpContext.SignInAsync(Scheme, principal, properties);

        // Issue the management cookie atomically for admin-capable accounts so one login (Password or Google)
        // serves every portal without a second /api/auth/login round-trip or Turnstile double-burn.
        if (SystemRoles.HasManagementAccess(user.Permissions))
            await LegacySessionCookie.SignInAsync(httpContext, user.Id, user.Username, user.DisplayName, user.SessionVersion, persistent);
    }

    public static UserSessionResponse FromUser(AuthUser user) => new(
        user.Id,
        user.Username,
        user.DisplayName,
        user.Email,
        user.Permissions,
        user.TeacherId,
        user.ProfileCompleted);

    public static UserSessionResponse FromPrincipal(ClaimsPrincipal principal)
    {
        var id = Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsed)
            ? parsed
            : Guid.Empty;
        var teacherId = Guid.TryParse(principal.FindFirstValue("teacher_id"), out var parsedTeacherId)
            ? parsedTeacherId
            : (Guid?)null;
        var profileClaim = principal.FindFirstValue("profile_completed");
        var profileCompleted = !string.Equals(profileClaim, "false", StringComparison.OrdinalIgnoreCase);

        return new UserSessionResponse(
            id,
            principal.FindFirstValue(ClaimTypes.Name) ?? string.Empty,
            principal.FindFirstValue("display_name") ?? principal.FindFirstValue(ClaimTypes.Name) ?? string.Empty,
            principal.FindFirstValue(ClaimTypes.Email),
            principal.FindAll("permission").Select(c => c.Value).Distinct(StringComparer.Ordinal).ToArray(),
            teacherId,
            profileCompleted);
    }
}
