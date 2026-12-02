using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Dar.Modules.Finance.Shared;

namespace Dar.Modules.Finance.Features.FinanceEntryOptions;

public static class ListFinanceEntryOptionsEndpoint
{
    /// <summary>GET /api/finance-entry-options?month=YYYY-MM[&amp;page&amp;pageSize] (finance.create, scoped rows).</summary>
    public static IEndpointRouteBuilder MapListFinanceEntryOptions(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/finance-entry-options", async Task<IResult> (
                string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
                FinanceEntryOptionsRepository repository, CancellationToken ct) =>
            {
                if (!BillingMonth.TryParse(month, out var billingMonth)) return BillingMonth.Invalid();
                var paging = new PageRequest(page, pageSize);
                var paged = page is not null || pageSize is not null;
                var (enrollments, enrollmentsTotal) = await repository.EnrollmentsAsync(principal, billingMonth, paged ? paging : null, ct);
                var (charges, chargesTotal) = await repository.ChargesAsync(principal, billingMonth, paged ? paging : null, ct);
                PaginationHeaderWriter.Write(http.Response, enrollmentsTotal, paging, enrollments.Count, paged);
                // Identity and opaque record ids only: no fees, payments, balances or payment status.
                return Results.Ok(new FinanceEntryOptionsResponse(billingMonth, enrollments, charges, enrollmentsTotal, chargesTotal));
            })
            .RequireAuthorization("finance.create")
            .Produces<FinanceEntryOptionsResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("ListFinanceEntryOptions")
            .WithTags("finance");
        return app;
    }
}
