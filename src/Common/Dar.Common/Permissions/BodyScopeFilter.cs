using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Dar.Common.Permissions;

/// <summary>
/// For a write whose target is named in the request body (for example the circle of a new schedule slot):
/// a restricted account may only proceed when that record is in its scope. With no id in the body the
/// target is unlinked, which fails closed for a restricted account. Accounts without scope rows pass.
/// Same rule as the legacy filter, applied after the body is bound.
/// </summary>
public sealed class BodyScopeFilter<TRequest>(string entityType, Func<TRequest, Guid?> idOf) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (http.User.Identity?.IsAuthenticated != true) return await next(context);
        var dataSource = http.RequestServices.GetRequiredService<NpgsqlDataSource>();
        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        var scope = await ScopeLoader.LoadAsync(connection, http.User, http.RequestAborted);
        if (scope.All) return await next(context);

        var id = context.Arguments.OfType<TRequest>().FirstOrDefault() is { } request ? idOf(request) : null;
        var target = id is { } value && value != Guid.Empty
            ? await EntityScopeTargets.ResolveAsync(connection, entityType, value, http.RequestAborted)
            : ScopeTarget.UnlinkedTarget;
        return ScopedEntityRules.Allows(scope, target)
            ? await next(context)
            : Results.Json(new { message = UnscopedOnlyEndpointFilter.DeniedMessage }, statusCode: StatusCodes.Status403Forbidden);
    }
}
