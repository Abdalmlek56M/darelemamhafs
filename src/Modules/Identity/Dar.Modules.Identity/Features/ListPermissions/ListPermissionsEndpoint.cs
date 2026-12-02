using Dar.Common.Domain;

namespace Dar.Modules.Identity.Features.ListPermissions;

public sealed record PermissionResponse(string Code, string NameAr);

public static class ListPermissionsEndpoint
{
    /// <summary>GET /api/admin/permissions: the permission catalog the users screen offers (users.manage).</summary>
    public static IEndpointRouteBuilder MapListPermissions(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/permissions", () =>
                Results.Ok(PermissionCodes.All.Select(permission => new PermissionResponse(permission.Code, permission.NameAr))))
            .RequireAuthorization("users.manage")
            .Produces<PermissionResponse[]>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("ListPermissions")
            .WithTags("identity");
        return app;
    }
}
