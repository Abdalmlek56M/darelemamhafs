using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Dar.Modules.Finance.Shared;

namespace Dar.Modules.Finance.Features.CollectionReports;

public static class CollectionReportsEndpoints
{
    /// <summary>
    /// GET /api/collection-reports and /api/collection-reports/{id} (finance.read). As in legacy, a
    /// scoped account is refused: a report covers the whole school.
    /// </summary>
    public static IEndpointRouteBuilder MapCollectionReportReads(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/collection-reports", async Task<IResult> (
                string? month, int? page, int? pageSize, HttpContext http,
                CollectionReportsRepository repository, CancellationToken ct) =>
            {
                var paging = new PageRequest(page, pageSize);
                var paged = page is not null || pageSize is not null;
                DateOnly? billingMonth = null;
                if (!string.IsNullOrWhiteSpace(month))
                {
                    if (!BillingMonth.TryParse(month, out var parsed)) return BillingMonth.Invalid();
                    billingMonth = parsed;
                }
                var (items, total) = await repository.ListAsync(billingMonth, paging, paged, ct);
                PaginationHeaderWriter.Write(http.Response, total, paging, items.Count, paged);
                return Results.Ok(items);
            })
            .RequireAuthorization("finance.read")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<List<CollectionReportSummary>>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("ListCollectionReports")
            .WithTags("finance");

        app.MapGet("/api/collection-reports/{id:guid}", async Task<IResult> (
                Guid id, CollectionReportsRepository repository, CancellationToken ct) =>
            {
                var report = await repository.FindAsync(id, ct);
                return report is null ? Results.NotFound() : Results.Ok(report);
            })
            .RequireAuthorization("finance.read")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<CollectionReportDetail>(StatusCodes.Status200OK)
            .Produces(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("GetCollectionReport")
            .WithTags("finance");
        return app;
    }
}
