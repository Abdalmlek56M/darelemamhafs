using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;

namespace Dar.Modules.Finance.Features.Charges;

/// <summary>
/// POST /api/charges (finance.create), PUT /api/charges/{id} (finance.edit and finance.read) and POST /api/charges/{id}/void
/// (finance.void) on the same URLs, JSON, statuses and Arabic messages as the legacy API. A restricted account may only touch
/// charges of its own circles; the amount is hidden from accounts without finance.read.
/// </summary>
public static class ChargeEndpoints
{
    public static IEndpointRouteBuilder MapChargeWrites(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/charges", CreateAsync)
            .RequireAuthorization("finance.create")
            .AddEndpointFilter(new BodyScopeFilter<ChargeWriteRequest>("enrollment", request => request.EnrollmentId))
            .Produces<CreatedCharge>(StatusCodes.Status201Created)
            .Produces<ReplayedCharge>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("CreateCharge").WithTags("finance");

        app.MapPut("/api/charges/{id:guid}", UpdateAsync)
            .RequireAuthorization("finance.edit", "finance.read")
            .AddEndpointFilter(new EntityScopeFilter("monthly-charge"))
            .Produces<UpdatedCharge>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("UpdateCharge").WithTags("finance");

        app.MapPost("/api/charges/{id:guid}/void", VoidAsync)
            .RequireAuthorization("finance.void")
            .AddEndpointFilter(new EntityScopeFilter("monthly-charge"))
            .Produces<VoidedCharge>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("VoidCharge").WithTags("finance");
        return app;
    }

    private static Task<IResult> CreateAsync(ChargeWriteRequest request, ClaimsPrincipal principal, HttpRequest http, ChargeCreateHandler handler, CancellationToken ct) =>
        handler.CreateAsync(request, principal, IdempotencyKey.Read(http), ct);

    private static Task<IResult> UpdateAsync(Guid id, ChargeUpdateRequest request, ClaimsPrincipal principal, ChargeUpdateHandler handler, CancellationToken ct) =>
        handler.UpdateAsync(id, request, principal, ct);

    private static Task<IResult> VoidAsync(Guid id, VoidRequest request, ClaimsPrincipal principal, ChargeVoidHandler handler, CancellationToken ct) =>
        handler.VoidAsync(id, request, principal, ct);
}
