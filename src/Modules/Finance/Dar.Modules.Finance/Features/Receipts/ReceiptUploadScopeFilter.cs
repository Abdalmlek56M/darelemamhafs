using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Finance.Features.Receipts;

/// <summary>
/// A restricted account may only upload a receipt for a charge of its own circles. The charge id is in the multipart form, so the filter
/// reads the form itself (the handler then reads the same cached form). No form, no valid charge id or a charge outside the scope is
/// refused with the legacy 403; accounts without scope rows pass.
/// </summary>
public sealed class ReceiptUploadScopeFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (http.User.Identity?.IsAuthenticated != true) return await next(context);
        var dataSource = http.RequestServices.GetRequiredService<NpgsqlDataSource>();
        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        var scope = await ScopeLoader.LoadAsync(connection, http.User, http.RequestAborted);
        if (scope.All) return await next(context);

        var chargeId = http.Request.HasFormContentType ? ReceiptForm.ChargeId(await http.Request.ReadFormAsync(http.RequestAborted)) : null;
        if (chargeId is { } id && ScopedEntityRules.Allows(scope, await EntityScopeTargets.ResolveAsync(connection, "monthly-charge", id, http.RequestAborted)))
            return await next(context);
        return Results.Json(new { message = UnscopedOnlyEndpointFilter.DeniedMessage }, statusCode: StatusCodes.Status403Forbidden);
    }
}
