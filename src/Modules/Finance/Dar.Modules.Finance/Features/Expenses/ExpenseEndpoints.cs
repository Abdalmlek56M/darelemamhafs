using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;

namespace Dar.Modules.Finance.Features.Expenses;

/// <summary>
/// The operating and advertising expense routes on the same URLs, JSON, statuses and Arabic messages as the legacy API:
/// GET lists of a month (finance.read, rows of the circles of the account), POST (finance.create) and PUT (finance.edit and
/// finance.read). A restricted account may only write to its own circles. Expenses are never deleted here; removal is the trash.
/// </summary>
public static class ExpenseEndpoints
{
    public static IEndpointRouteBuilder MapExpenses(this IEndpointRouteBuilder app)
    {
        MapOperating(app);
        MapAdvertising(app);
        return app;
    }

    private static void MapOperating(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/operating-expenses", ListOperatingAsync)
            .RequireAuthorization("finance.read")
            .Produces<List<OperatingExpenseRow>>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("ListOperatingExpenses").WithTags("finance");
        app.MapPost("/api/operating-expenses", (OperatingExpenseWriteRequest request, ClaimsPrincipal principal, OperatingExpenseHandler handler, CancellationToken ct) =>
                handler.CreateAsync(request, principal, ct))
            .RequireAuthorization("finance.create")
            .AddEndpointFilter(new BodyScopeFilter<OperatingExpenseWriteRequest>("circle", request => request.CircleId))
            .Produces<CreatedOperatingExpense>(StatusCodes.Status201Created)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("CreateOperatingExpense").WithTags("finance");
        app.MapPut("/api/operating-expenses/{id:guid}", (Guid id, OperatingExpenseWriteRequest request, ClaimsPrincipal principal, OperatingExpenseHandler handler, CancellationToken ct) =>
                handler.UpdateAsync(id, request, principal, ct))
            .RequireAuthorization("finance.edit", "finance.read")
            .AddEndpointFilter(new EntityScopeFilter("operating-expense"))
            .AddEndpointFilter(new BodyScopeFilter<OperatingExpenseWriteRequest>("circle", request => request.CircleId))
            .Produces<UpdatedOperatingExpense>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("UpdateOperatingExpense").WithTags("finance");
    }

    private static void MapAdvertising(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/advertising-expenses", ListAdvertisingAsync)
            .RequireAuthorization("finance.read")
            .Produces<List<AdvertisingExpenseRow>>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("ListAdvertisingExpenses").WithTags("finance");
        app.MapPost("/api/advertising-expenses", (AdvertisingExpenseWriteRequest request, ClaimsPrincipal principal, AdvertisingExpenseHandler handler, CancellationToken ct) =>
                handler.CreateAsync(request, principal, ct))
            .RequireAuthorization("finance.create")
            .AddEndpointFilter(new BodyScopeFilter<AdvertisingExpenseWriteRequest>("circle", request => request.CircleId))
            .Produces<CreatedAdvertisingExpense>(StatusCodes.Status201Created)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("CreateAdvertisingExpense").WithTags("finance");
        app.MapPut("/api/advertising-expenses/{id:guid}", (Guid id, AdvertisingExpenseWriteRequest request, ClaimsPrincipal principal, AdvertisingExpenseHandler handler, CancellationToken ct) =>
                handler.UpdateAsync(id, request, principal, ct))
            .RequireAuthorization("finance.edit", "finance.read")
            .AddEndpointFilter(new EntityScopeFilter("advertising-expense"))
            .AddEndpointFilter(new BodyScopeFilter<AdvertisingExpenseWriteRequest>("circle", request => request.CircleId))
            .Produces<UpdatedAdvertisingExpense>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .WithName("UpdateAdvertisingExpense").WithTags("finance");
    }

    private static async Task<IResult> ListOperatingAsync(
        string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal, OperatingExpenseRepository repository, CancellationToken ct)
    {
        if (!BillingMonth.TryParse(month, out var from)) return BillingMonth.Invalid();
        return await PagedReplies.ListAsync(http, page, pageSize, (paging, paged) => repository.ListAsync(principal, from, paging, paged, ct));
    }

    private static async Task<IResult> ListAdvertisingAsync(
        string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal, AdvertisingExpenseRepository repository, CancellationToken ct)
    {
        if (!BillingMonth.TryParse(month, out var from)) return BillingMonth.Invalid();
        return await PagedReplies.ListAsync(http, page, pageSize, (paging, paged) => repository.ListAsync(principal, from, paging, paged, ct));
    }
}
