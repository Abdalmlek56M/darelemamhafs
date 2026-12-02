using System.Security.Claims;

namespace Dar.Common.Audit;

/// <summary>Who did it: the signed-in user's id and the name stored beside an audit row.</summary>
public static class AuditActor
{
    public const string UnknownName = "حساب غير معروف";

    public static Guid? IdOf(ClaimsPrincipal principal) =>
        Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    public static string DisplayNameOf(ClaimsPrincipal principal) =>
        principal.FindFirst("display_name")?.Value ?? principal.FindFirst(ClaimTypes.Name)?.Value ?? UnknownName;
}
