using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;

namespace Dar.Modules.Identity.Infrastructure;

/// <summary>
/// The admin cookie ticket carries the identity, display name and session version only. Permissions are read
/// from the database on every request (see <see cref="AdminSessionBridge"/>), so the ticket stays small however
/// large the permission catalog grows. Decryption is untouched: cookies written with permission claims still validate.
/// Byte-compatible with the format dar-legacy has always used, so either host reads the other's cookie.
/// </summary>
public sealed class SlimAdminTicketDataFormat(ISecureDataFormat<AuthenticationTicket> inner) : ISecureDataFormat<AuthenticationTicket>
{
    private static readonly string[] DatabaseClaims = ["permission", "teacher_id"];

    public string Protect(AuthenticationTicket data) => Protect(data, purpose: null);

    public string Protect(AuthenticationTicket data, string? purpose)
    {
        var identity = new ClaimsIdentity(
            data.Principal.Claims.Where(claim => !DatabaseClaims.Contains(claim.Type)),
            data.Principal.Identity?.AuthenticationType ?? data.AuthenticationScheme);
        return inner.Protect(new AuthenticationTicket(new ClaimsPrincipal(identity), data.Properties, data.AuthenticationScheme), purpose);
    }

    public AuthenticationTicket? Unprotect(string? protectedText) => inner.Unprotect(protectedText);

    public AuthenticationTicket? Unprotect(string? protectedText, string? purpose) => inner.Unprotect(protectedText, purpose);
}
