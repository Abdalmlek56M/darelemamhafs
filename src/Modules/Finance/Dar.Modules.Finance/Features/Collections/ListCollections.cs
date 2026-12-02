using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Dar.Modules.Finance.Shared;

namespace Dar.Modules.Finance.Features.Collections;

public static class ListCollectionsEndpoint
{
    /// <summary>GET /api/collections?month=YYYY-MM[&amp;page&amp;pageSize] (finance.read, scoped rows).</summary>
    public static IEndpointRouteBuilder MapListCollections(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/collections", async Task<IResult> (
                string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
                CollectionsRepository repository, CancellationToken ct) =>
            {
                if (!BillingMonth.TryParse(month, out var billingMonth)) return BillingMonth.Invalid();
                var paging = new PageRequest(page, pageSize);
                var paged = page is not null || pageSize is not null;
                var (rows, total) = await repository.LoadAsync(principal, billingMonth, paged ? paging : null, ct);
                PaginationHeaderWriter.Write(http.Response, total, paging, rows.Length, paged);
                return Results.Ok(rows);
            })
            .RequireAuthorization("finance.read")
            .Produces<CollectionRow[]>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("ListCollections")
            .WithTags("finance");
        return app;
    }
}
