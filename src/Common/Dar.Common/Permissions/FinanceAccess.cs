using System.Security.Claims;

namespace Dar.Common.Permissions;

/// <summary>The two money rights every admin write checks: seeing money (finance.read) and changing it (finance.read plus finance.edit).</summary>
public static class FinanceAccess
{
    public static bool CanRead(ClaimsPrincipal principal) => principal.HasClaim("permission", "finance.read");

    public static bool CanEdit(ClaimsPrincipal principal) => CanRead(principal) && principal.HasClaim("permission", "finance.edit");
}
