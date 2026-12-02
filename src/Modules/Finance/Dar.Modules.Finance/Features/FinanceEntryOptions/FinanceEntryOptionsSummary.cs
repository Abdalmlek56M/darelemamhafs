using System.Security.Claims;
using Dar.Modules.Finance.Persistence;
using Dar.Modules.Finance.Shared;

namespace Dar.Modules.Finance.Features.FinanceEntryOptions;

public sealed record FinanceEntryOptionsSummaryResponse(string BillingMonth, long Enrollments, long Charges);

public static class FinanceEntryOptionsSummaryEndpoint
{
    /// <summary>GET /api/summary/finance-entry-options?month=YYYY-MM (finance.create, scoped counts).</summary>
    public static IEndpointRouteBuilder MapFinanceEntryOptionsSummary(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/summary/finance-entry-options", async Task<IResult> (
                string? month, ClaimsPrincipal principal, FinanceEntryOptionsRepository repository, CancellationToken ct) =>
            {
                if (!BillingMonth.TryParse(month, out var billingMonth)) return BillingMonth.Invalid();
                var (enrollments, charges) = await repository.CountsAsync(principal, billingMonth, ct);
                return Results.Ok(new FinanceEntryOptionsSummaryResponse(BillingMonth.Format(billingMonth), enrollments, charges));
            })
            .RequireAuthorization("finance.create")
            .Produces<FinanceEntryOptionsSummaryResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("GetFinanceEntryOptionsSummary")
            .WithTags("finance");
        return app;
    }
}
