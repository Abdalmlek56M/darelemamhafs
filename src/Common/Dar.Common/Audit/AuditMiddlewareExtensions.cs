using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
namespace Dar.Common.Audit;

public static class AuditMiddlewareExtensions
{
    /// <summary>Adds the audit trail after authorization. Pass a scope to audit only some paths (default: all of /api).</summary>
    public static IApplicationBuilder UseAuditTrail(this IApplicationBuilder app, AuditScope? scope = null) =>
        app.UseMiddleware<AuditMiddleware>(scope ?? AuditScope.AllApi);
}
