using System.Security.Claims;
using Dar.Modules.Identity.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace Dar.Modules.Identity.Features.LegacyAuth;

/// <summary>
/// Issues and ends the admin cookie exactly as dar-legacy did: the claims of the legacy ticket (id, username,
/// display name, session version; permissions are read from the database per request), a session cookie unless
/// "remember me" asks for 30 days. The ticket is written through the bridge scheme, whose options carry the legacy
/// name, flags and data-protection purpose, so dar-legacy reads what this host writes and the reverse.
/// </summary>
public static class LegacySessionCookie
{
    public const int RememberDays = 30;

    public static Task SignInAsync(HttpContext http, Guid id, string username, string displayName, int sessionVersion, bool rememberMe)
    {
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, id.ToString()),
            new Claim(ClaimTypes.Name, username),
            new Claim("display_name", displayName),
            new Claim("session_version", sessionVersion.ToString(System.Globalization.CultureInfo.InvariantCulture)),
        };
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme));
        var properties = new AuthenticationProperties { IsPersistent = rememberMe, AllowRefresh = true };
        if (rememberMe) properties.ExpiresUtc = DateTimeOffset.UtcNow.AddDays(RememberDays);
        return http.SignInAsync(AdminSessionBridge.Scheme, principal, properties);
    }

    public static Task SignOutAsync(HttpContext http) => http.SignOutAsync(AdminSessionBridge.Scheme);

    public static Guid ActorId(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : Guid.Empty;

    public static LegacySession ToSession(ClaimsPrincipal principal) => new(
        ActorId(principal),
        principal.Identity?.Name ?? string.Empty,
        principal.FindFirstValue("display_name") ?? principal.Identity?.Name ?? string.Empty,
        principal.FindAll("permission").Select(claim => claim.Value).Distinct().ToArray());
}
