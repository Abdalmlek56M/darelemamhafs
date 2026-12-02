using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Persistence;

namespace Dar.Modules.Attendance.Features.AdminRequests;

/// <summary>
/// The admin screen for teacher requests on the same URLs, JSON, statuses and Arabic messages as the legacy API:
/// GET /api/admin/requests, PUT /api/admin/requests/{id} and POST .../review (attendance.edit), POST .../delete and
/// .../reopen (users.manage). The list covers the whole school, so a restricted account is refused; the routes with an
/// id check the request's circle and teacher against the account's scope.
/// </summary>
public static class AdminRequestEndpoints
{
    private static readonly string[] Statuses = ["pending", "approved", "rejected", "cancelled", "all"];

    public static IEndpointRouteBuilder MapAdminRequests(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/requests", ListAsync)
            .RequireAuthorization("attendance.edit")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<AdminRequestList>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("ListAdminRequests").WithTags("attendance");

        app.MapPost("/api/admin/requests/{id:guid}/review", ReviewAsync)
            .RequireAuthorization("attendance.edit")
            .AddEndpointFilter<RequestScopeFilter>()
            .Produces<RequestStatusReply>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("ReviewAdminRequest").WithTags("attendance");

        app.MapPut("/api/admin/requests/{id:guid}", EditAsync)
            .RequireAuthorization("attendance.edit")
            .AddEndpointFilter<RequestScopeFilter>()
            .Produces<RequestStatusReply>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("EditAdminRequest").WithTags("attendance");

        app.MapPost("/api/admin/requests/{id:guid}/delete", DeleteAsync)
            .RequireAuthorization("users.manage")
            .AddEndpointFilter<RequestScopeFilter>()
            .Produces<RequestDeletedReply>(StatusCodes.Status200OK)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("DeleteAdminRequest").WithTags("attendance");

        app.MapPost("/api/admin/requests/{id:guid}/reopen", ReopenAsync)
            .RequireAuthorization("users.manage")
            .AddEndpointFilter<RequestScopeFilter>()
            .Produces<RequestStatusReply>(StatusCodes.Status200OK)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("ReopenAdminRequest").WithTags("attendance");
        return app;
    }

    private static async Task<IResult> ListAsync(string? status, int? page, int? pageSize, HttpContext http, AdminRequestRepository repository, CancellationToken ct)
    {
        var wanted = string.IsNullOrWhiteSpace(status) ? "pending" : status.Trim().ToLowerInvariant();
        if (!Statuses.Contains(wanted))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["status"] = ["حالة غير صحيحة."] });
        return await PagedReplies.ListAsync(http, page, pageSize,
            (paging, paged) => repository.ListAsync(wanted, paging, paged, ct),
            rows => new AdminRequestList(rows.Count, rows));
    }

    private static Task<IResult> ReviewAsync(Guid id, AdminReviewRequest request, ClaimsPrincipal principal, AdminRequestReviewHandler handler, CancellationToken ct) =>
        handler.ReviewAsync(id, request, principal, ct);

    private static Task<IResult> EditAsync(Guid id, AdminRequestEditRequest request, ClaimsPrincipal principal, AdminRequestEditHandler handler, CancellationToken ct) =>
        handler.EditAsync(id, request, principal, ct);

    private static Task<IResult> DeleteAsync(Guid id, ClaimsPrincipal principal, AdminRequestEditHandler handler, CancellationToken ct) =>
        handler.DeleteAsync(id, principal, ct);

    private static Task<IResult> ReopenAsync(Guid id, ClaimsPrincipal principal, AdminRequestReopenHandler handler, CancellationToken ct) =>
        handler.ReopenAsync(id, principal, ct);
}
