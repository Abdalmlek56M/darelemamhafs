using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;

namespace Dar.Modules.Identity.Features.AdminUsers;

/// <summary>
/// The users screen on the same URLs, JSON, statuses and Arabic messages as the legacy API (all need users.manage):
/// GET and POST /api/admin/users, PUT /{id}, PUT /{id}/access and DELETE /{id} (which only disables the account).
/// </summary>
public static class AdminUserEndpoints
{
    public static IEndpointRouteBuilder MapAdminUsers(this IEndpointRouteBuilder app)
    {
        var users = app.MapGroup("/api/admin/users").RequireAuthorization("users.manage").AddEndpointFilter<UnscopedOnlyEndpointFilter>().WithTags("identity");

        app.MapGet("/api/admin/roles", () => Results.Ok(SystemRoles.All))
            .RequireAuthorization("users.manage")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<SystemRoleDefinition[]>(StatusCodes.Status200OK)
            .WithName("ListSystemRoles")
            .WithTags("identity");

        users.MapGet("", ListAsync)
            .Produces<AdminUserResponse[]>(StatusCodes.Status200OK).WithName("ListAdminUsers");
        users.MapPost("", (AdminUserWriteRequest request, ClaimsPrincipal principal, AdminUserHandler handler, CancellationToken ct) =>
                handler.CreateAsync(request, principal, ct))
            .Produces<CreatedAdminUser>(StatusCodes.Status201Created).WithName("CreateAdminUser")
            .ProducesValidationProblem().Produces<ApiMessage>(StatusCodes.Status403Forbidden).Produces<ApiMessage>(StatusCodes.Status409Conflict);
        users.MapPut("/{id:guid}", (Guid id, AdminUserWriteRequest request, ClaimsPrincipal principal, AdminUserHandler handler, CancellationToken ct) =>
                handler.UpdateAsync(id, request, principal, ct))
            .Produces<UpdatedAdminUser>(StatusCodes.Status200OK).WithName("UpdateAdminUser")
            .ProducesValidationProblem().Produces<ApiMessage>(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound).Produces<ApiMessage>(StatusCodes.Status409Conflict);
        users.MapPut("/{id:guid}/access", (Guid id, AdminUserAccessRequest request, ClaimsPrincipal principal, AdminUserHandler handler, CancellationToken ct) =>
                handler.UpdateAccessAsync(id, request, principal, ct))
            .Produces<UpdatedUserAccess>(StatusCodes.Status200OK).WithName("UpdateAdminUserAccess")
            .ProducesValidationProblem().Produces<ApiMessage>(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound).Produces<ApiMessage>(StatusCodes.Status409Conflict);
        users.MapPost("/{id:guid}/profile-review", RequestProfileReview.HandleAsync)
            .Produces<ProfileReviewReceipt>().Produces(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(403).Produces<ApiMessage>(409).WithName("RequestUserProfileReview");
        users.MapPost("/profile-review-all", RequestProfileReview.HandleAllAsync)
            .Produces<BulkProfileReviewReceipt>().WithName("RequestAllUsersProfileReview");
        users.MapDelete("/{id:guid}", (Guid id, ClaimsPrincipal principal, AdminUserHandler handler, CancellationToken ct) =>
                handler.DeactivateAsync(id, principal, ct))
            .Produces<DeactivatedAdminUser>(StatusCodes.Status200OK).WithName("DeactivateAdminUser")
            .Produces<ApiMessage>(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound).Produces<ApiMessage>(StatusCodes.Status409Conflict);
        return app;
    }

    private static async Task<IResult> ListAsync(int? page, int? pageSize, string? search, string? role, HttpContext http, AdminUserReader reader, CancellationToken ct)
    {
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var (rows, total) = await reader.ListAsync(paging, paged, ct, search, role);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(rows);
    }
}
