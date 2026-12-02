using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;

namespace Dar.Api.Infrastructure.Http;

/// <summary>
/// Routes ported from the legacy backend keep the legacy HTTP contract so the frontend and the
/// parity goldens see no difference: no-store caching headers, an empty body for a bare 401/403/404,
/// and no trace id in validation errors. Everything under /api/v1 keeps the modular contract.
/// </summary>
public static class LegacyContract
{
    private static readonly PathString Api = new("/api");
    private static readonly PathString ModularApi = new("/api/v1");
    private static readonly PathString OpenApi = new("/api/openapi");

    /// <summary>True for /api/... paths that are not part of the modular /api/v1 or OpenAPI surface.</summary>
    public static bool AppliesTo(PathString path) =>
        path.StartsWithSegments(Api) && !path.StartsWithSegments(ModularApi) && !path.StartsWithSegments(OpenApi);

    public static void ApplyCacheHeaders(HttpResponse response)
    {
        response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        response.Headers.Pragma = "no-cache";
    }

    /// <summary>Status-code pages: legacy paths answer a bare status with an empty body, others get problem details.</summary>
    public static async Task WriteStatusPageAsync(StatusCodeContext context)
    {
        var http = context.HttpContext;
        if (AppliesTo(http.Request.Path)) return;
        var problems = http.RequestServices.GetService<IProblemDetailsService>();
        if (problems is not null) await problems.TryWriteAsync(new ProblemDetailsContext { HttpContext = http });
    }

    /// <summary>Legacy validation errors carry no trace id.</summary>
    public static void CustomizeProblem(ProblemDetailsContext context)
    {
        if (AppliesTo(context.HttpContext.Request.Path)) context.ProblemDetails.Extensions.Remove("traceId");
    }
}
