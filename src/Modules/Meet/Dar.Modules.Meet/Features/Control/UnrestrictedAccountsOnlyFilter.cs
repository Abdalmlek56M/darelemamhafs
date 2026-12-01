using Dar.Modules.Meet.Application;
using Npgsql;

namespace Dar.Modules.Meet.Features.Control;

/// <summary>
/// The recorder, its jobs, the alert list and the module settings are shared by every circle and
/// carry no circle of their own, so an account restricted to some circles may not use them.
/// Accounts without scope rows (and users.manage) are unchanged.
/// </summary>
public sealed class UnrestrictedAccountsOnlyFilter(NpgsqlDataSource dataSource) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var scope = await MeetAccessScope.LoadAsync(dataSource, http.User, http.RequestAborted);
        if (scope.All) return await next(context);
        return Results.Json(new { message = "هذه الأداة لا تعمل مع حساب مقيّد بحلقات محددة." }, statusCode: StatusCodes.Status403Forbidden);
    }
}
