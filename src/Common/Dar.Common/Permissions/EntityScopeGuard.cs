using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Dar.Common.Permissions;

/// <summary>
/// For a read whose record comes from the query string (the roster of one slot): the same rule as
/// <see cref="EntityScopeFilter"/>, asked inside the handler. Null means allowed; otherwise the 403 answer.
/// </summary>
public static class EntityScopeGuard
{
    public static async Task<IResult?> RequireAsync(NpgsqlDataSource db, ClaimsPrincipal principal, string entityType, Guid id, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        var scope = await ScopeLoader.LoadAsync(connection, principal, ct);
        if (scope.All) return null;
        var target = await EntityScopeTargets.ResolveAsync(connection, entityType, id, ct);
        return ScopedEntityRules.Allows(scope, target) ? null : StudentScopeGuard.Denied();
    }
}
