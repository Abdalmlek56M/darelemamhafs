using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Attendance.Features.AdminRequests;

/// <summary>
/// A restricted account may only act on requests of its own circles and teachers. The target is the request's circle and
/// teacher; an unknown request is refused (403) rather than reported missing. Accounts without scope rows pass.
/// Same rule and answer as the legacy API.
/// </summary>
public sealed class RequestScopeFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (http.User.Identity?.IsAuthenticated != true) return await next(context);
        var dataSource = http.RequestServices.GetRequiredService<NpgsqlDataSource>();
        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        var scope = await ScopeLoader.LoadAsync(connection, http.User, http.RequestAborted);
        if (scope.All) return await next(context);

        var id = context.Arguments.OfType<Guid>().FirstOrDefault();
        var target = await ResolveAsync(connection, id, http.RequestAborted);
        return ScopedEntityRules.Allows(scope, target)
            ? await next(context)
            : Results.Json(new { message = UnscopedOnlyEndpointFilter.DeniedMessage }, statusCode: StatusCodes.Status403Forbidden);
    }

    private static async Task<ScopeTarget> ResolveAsync(NpgsqlConnection connection, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT teacher_id,circle_id FROM attendance_requests WHERE id=@id;", connection);
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? new ScopeTarget(reader.GetGuid(1), reader.GetGuid(0)) : ScopeTarget.UnlinkedTarget;
    }
}
