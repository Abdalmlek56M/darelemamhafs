using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;

namespace Dar.Modules.Finance.Features.Payments;

/// <summary>
/// POST /api/payments (finance.create) and POST /api/payments/{id}/void (finance.void) on the same URLs, JSON, statuses and Arabic
/// messages as the legacy API. A restricted account may only touch payments of its own circles; the amount is hidden from accounts
/// without finance.read. The receipt routes (/with-receipt and GET /{id}/receipt) stay on the legacy host until the media wave.
/// </summary>
public static class PaymentEndpoints
{
    public static IEndpointRouteBuilder MapPaymentWrites(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/payments", CreateAsync)
            .RequireAuthorization("finance.create")
            .AddEndpointFilter(new BodyScopeFilter<PaymentWriteRequest>("monthly-charge", request => request.MonthlyChargeId))
            .Produces<CreatedPayment>(StatusCodes.Status201Created)
            .Produces<ReplayedPayment>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("CreatePayment").WithTags("finance");

        app.MapPost("/api/payments/{id:guid}/void", VoidAsync)
            .RequireAuthorization("finance.void")
            .AddEndpointFilter(new EntityScopeFilter("payment"))
            .Produces<VoidedPayment>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("VoidPayment").WithTags("finance");
        return app;
    }

    private static Task<IResult> CreateAsync(PaymentWriteRequest request, ClaimsPrincipal principal, HttpRequest http, PaymentCreateHandler handler, CancellationToken ct) =>
        handler.CreateAsync(request, principal, IdempotencyKey.Read(http), ct);

    private static Task<IResult> VoidAsync(Guid id, VoidRequest request, ClaimsPrincipal principal, PaymentVoidHandler handler, CancellationToken ct) =>
        handler.VoidAsync(id, request, principal, ct);
}
