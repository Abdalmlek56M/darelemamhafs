using System.Security.Claims;

namespace Dar.Common.Assistant;

/// <summary>Who is asking the school assistant, decided from the real session (never from the request). The assistant only widens
/// what it may say as the tier rises: public sees approved school information only; admin may read school-wide data.</summary>
public static class AssistantTier
{
    public static string Of(ClaimsPrincipal user)
    {
        if (user.Identity?.IsAuthenticated != true) return "public";
        if (user.HasClaim("permission", "settings.manage")) return "admin";
        if (user.HasClaim("permission", "supervisor.portal")) return "supervisor";
        if (user.HasClaim("permission", "teacher.portal")) return "teacher";
        return "member";
    }
}
