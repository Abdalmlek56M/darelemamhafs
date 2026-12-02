using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Persistence;

namespace Dar.Modules.Academic.Features.Circles;

/// <summary>
/// GET /api/circles and /api/circles/{id}/students (circles.read) on the same URLs and with the same JSON
/// as the legacy API. A restricted account only sees its own circles; fees need finance.read.
/// </summary>
public static class CircleReadEndpoints
{
    public static IEndpointRouteBuilder MapCircleReads(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/circles", ListAsync)
            .RequireAuthorization("circles.read")
            .Produces<List<AdminCircle>>(StatusCodes.Status200OK)
            .WithName("ListAdminCircles")
            .WithTags("academic");

        app.MapGet("/api/circles/{id:guid}/students", StudentsAsync)
            .RequireAuthorization("circles.read")
            .AddEndpointFilter(new EntityScopeFilter("circle"))
            .Produces<List<CircleStudent>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("ListCircleStudents")
            .WithTags("academic");
        return app;
    }

    private static async Task<IResult> ListAsync(
        string? search, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
        CircleReadRepository repository, CancellationToken ct)
    {
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var (rows, total) = await repository.ListAsync(principal, search, paging, paged, CanReadFinance(principal), ct);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(rows);
    }

    private static async Task<IResult> StudentsAsync(
        Guid id, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
        CircleReadRepository repository, CancellationToken ct)
    {
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var (rows, total) = await repository.StudentsAsync(id, paging, paged, CanReadFinance(principal), ct);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(rows);
    }

    private static bool CanReadFinance(ClaimsPrincipal principal) => principal.HasClaim("permission", "finance.read");
}
