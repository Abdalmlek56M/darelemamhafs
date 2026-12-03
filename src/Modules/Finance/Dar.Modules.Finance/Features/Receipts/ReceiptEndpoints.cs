using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;

namespace Dar.Modules.Finance.Features.Receipts;

/// <summary>
/// The receipt routes on the same URLs, headers, statuses and Arabic messages as the legacy API: POST /api/payments/with-receipt
/// (finance.create, multipart) and GET /api/payments/{id}/receipt (finance.read). A restricted account only reaches payments and
/// charges of its own circles.
/// </summary>
public static class ReceiptEndpoints
{
    public static IEndpointRouteBuilder MapReceipts(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/payments/with-receipt", (HttpRequest http, ClaimsPrincipal principal, ReceiptUploadHandler handler, CancellationToken ct) => handler.UploadAsync(http, principal, ct))
            .RequireAuthorization("finance.create").AddEndpointFilter<ReceiptUploadScopeFilter>().DisableAntiforgery()
            // No Accepts(): that metadata makes routing answer a JSON body with 415, legacy answers 400 with an Arabic message (the handler checks).
            .WithDescription("multipart/form-data: monthlyChargeId, amount, method, reference, note, receipt (the image file).")
            .Produces<PaymentWithReceipt>(StatusCodes.Status201Created).Produces<ReplayedPayment>(StatusCodes.Status200OK)
            .ProducesValidationProblem().Produces<ApiMessage>(StatusCodes.Status400BadRequest)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound).Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("CreatePaymentWithReceipt").WithTags("finance");

        app.MapGet("/api/payments/{id:guid}/receipt", (Guid id, bool? download, HttpContext http, ReceiptDownloadHandler handler, CancellationToken ct) => handler.DownloadAsync(id, download, http, ct))
            .RequireAuthorization("finance.read").AddEndpointFilter(new EntityScopeFilter("payment"))
            .Produces(StatusCodes.Status200OK, null, "image/png", "image/jpeg", "image/webp").Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .WithName("GetPaymentReceipt").WithTags("finance");
        return app;
    }
}
