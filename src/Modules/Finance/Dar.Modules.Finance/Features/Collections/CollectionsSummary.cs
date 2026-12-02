using System.Security.Claims;
using Dar.Modules.Finance.Persistence;
using Dar.Modules.Finance.Shared;

namespace Dar.Modules.Finance.Features.Collections;

public sealed record CollectionsSummaryResponse(string BillingMonth, int RowCount, decimal TotalDue, decimal TotalPaid, decimal TotalBalance);

public static class CollectionsSummaryEndpoint
{
    /// <summary>GET /api/summary/collections?month=YYYY-MM (finance.read, scoped rows).</summary>
    public static IEndpointRouteBuilder MapCollectionsSummary(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/summary/collections", async Task<IResult> (
                string? month, ClaimsPrincipal principal, CollectionsRepository repository, CancellationToken ct) =>
            {
                if (!BillingMonth.TryParse(month, out var billingMonth)) return BillingMonth.Invalid();
                var (rows, _) = await repository.LoadAsync(principal, billingMonth, null, ct);
                return Results.Ok(new CollectionsSummaryResponse(
                    BillingMonth.Format(billingMonth),
                    rows.Length,
                    rows.Sum(row => row.AmountDue),
                    rows.Sum(row => row.PaidAmount),
                    rows.Sum(row => row.Balance)));
            })
            .RequireAuthorization("finance.read")
            .Produces<CollectionsSummaryResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("GetCollectionsSummary")
            .WithTags("finance");
        return app;
    }
}
