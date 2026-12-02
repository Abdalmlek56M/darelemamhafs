using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Dar.Modules.Finance.Shared;

namespace Dar.Modules.Finance.Features.ProfitSummary;

public sealed class ProfitSummaryHandler(
    CollectionsRepository collections, ProfitSummaryRepository ledger)
{
    public async Task<ProfitSummaryResponse> HandleAsync(ClaimsPrincipal principal, DateOnly monthStart, CancellationToken ct)
    {
        var monthEnd = monthStart.AddMonths(1);
        var (rows, _) = await collections.LoadAsync(principal, monthStart, null, ct);
        var advertising = await ledger.AdvertisingByCircleAsync(monthStart, monthEnd, ct);
        var operating = await ledger.OperatingExpensesAsync(monthStart, monthEnd, ct);
        var unmarked = await ledger.UnmarkedPastSessionsAsync(monthStart, monthEnd, ct);
        var teachers = await ledger.TeacherPayAsync(monthStart, monthEnd, ct);
        var byCircle = await ledger.TeacherPayByCircleAsync(monthStart, monthEnd, ct);

        return new ProfitSummaryBuilder()
            .AddCollections(rows)
            .AddAdvertising(advertising)
            .AddOperatingExpenses(operating)
            .AddTeacherPayByCircle(byCircle)
            .Build(BillingMonth.Format(monthStart), teachers, unmarked);
    }
}

public static class ProfitSummaryEndpoint
{
    /// <summary>GET /api/summary/profit?month=YYYY-MM (finance.read; accounts with a scope are refused, as in legacy).</summary>
    public static IEndpointRouteBuilder MapProfitSummary(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/summary/profit", async Task<IResult> (
                string? month, ClaimsPrincipal principal, ProfitSummaryHandler handler, CancellationToken ct) =>
            {
                if (!BillingMonth.TryParse(month, out var monthStart)) return BillingMonth.Invalid();
                return Results.Ok(await handler.HandleAsync(principal, monthStart, ct));
            })
            .RequireAuthorization("finance.read")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<ProfitSummaryResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("GetProfitSummary")
            .WithTags("finance");
        return app;
    }
}
