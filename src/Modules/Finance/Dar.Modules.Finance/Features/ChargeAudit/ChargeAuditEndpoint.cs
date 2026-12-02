using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Dar.Modules.Finance.Shared;

namespace Dar.Modules.Finance.Features.ChargeAudit;

public static class ChargeAuditEndpoint
{
    /// <summary>
    /// GET /api/admin/charge-audit?month=YYYY-MM[&amp;page&amp;pageSize] (finance.read, scoped rows). As in
    /// legacy the month is required and may not lie more than one month in the future.
    /// </summary>
    public static IEndpointRouteBuilder MapChargeAudit(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/charge-audit", async Task<IResult> (
                string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
                ChargeAuditRepository repository, CancellationToken ct) =>
            {
                if (!BillingMonth.TryParse(month, out var billingMonth)
                    || billingMonth > DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)))
                    return BillingMonth.Invalid();
                var paging = new PageRequest(page, pageSize);
                var paged = page is not null || pageSize is not null;
                var (rows, total) = await repository.ListAsync(principal, billingMonth, paging, paged, ct);
                PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
                return Results.Ok(new ChargeAuditReport(BillingMonth.Format(billingMonth), rows.Count, rows, total));
            })
            .RequireAuthorization("finance.read")
            .Produces<ChargeAuditReport>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("GetChargeAudit")
            .WithTags("finance");
        return app;
    }
}
