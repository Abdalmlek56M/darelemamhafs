using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Dar.Common.Permissions;

/// <summary>
/// For read routes that cover the whole school (profit summary, collection reports) and have no
/// single circle or teacher to check. Accounts without scope rows (and users.manage) pass; a
/// restricted account is refused, the same fail-closed answer the legacy scope filter gives when
/// a route has no resolvable target. Anonymous calls pass on to the authorization layer.
/// </summary>
public sealed class UnscopedOnlyEndpointFilter : IEndpointFilter
{
    public const string DeniedMessage = "هذا السجل خارج نطاقك.";

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (http.User.Identity?.IsAuthenticated != true) return await next(context);
        var dataSource = http.RequestServices.GetRequiredService<NpgsqlDataSource>();
        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        var scope = await ScopeLoader.LoadAsync(connection, http.User, http.RequestAborted);
        if (scope.All) return await next(context);
        return Results.Json(new { message = DeniedMessage }, statusCode: StatusCodes.Status403Forbidden);
    }
}
