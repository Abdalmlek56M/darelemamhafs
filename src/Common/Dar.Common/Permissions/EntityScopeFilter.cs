using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Dar.Common.Permissions;

/// <summary>
/// For a route that names one record in its path (for example a circle id): a restricted account may
/// only reach it when the record belongs to its circles or teachers. Accounts without scope rows (and
/// users.manage) pass; a missing record is refused for a restricted account, like the legacy filter.
/// </summary>
public sealed class EntityScopeFilter(string entityType, string routeKey = "id") : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (http.User.Identity?.IsAuthenticated != true) return await next(context);
        var dataSource = http.RequestServices.GetRequiredService<NpgsqlDataSource>();
        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        var scope = await ScopeLoader.LoadAsync(connection, http.User, http.RequestAborted);
        if (scope.All) return await next(context);

        var target = Guid.TryParse(http.Request.RouteValues[routeKey]?.ToString(), out var id)
            ? await EntityScopeTargets.ResolveAsync(connection, entityType, id, http.RequestAborted)
            : ScopeTarget.UnlinkedTarget;
        return ScopedEntityRules.Allows(scope, target)
            ? await next(context)
            : Results.Json(new { message = UnscopedOnlyEndpointFilter.DeniedMessage }, statusCode: StatusCodes.Status403Forbidden);
    }
}
