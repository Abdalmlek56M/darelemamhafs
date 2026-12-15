using System.Security.Claims;
using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>One caller's hosting rights, loaded once and asked about any number of rooms.</summary>
public sealed record HostRights(ClaimsPrincipal Principal, Guid? TeacherId, AccessScope? Supervised)
{
    public bool Hosts(Guid circleId, Guid? circleTeacherId) =>
        LiveKitRoomPolicy.IsHostUser(Principal, circleId, circleTeacherId, TeacherId, Supervised);
}

/// <summary>
/// Decides who hosts a circle's room. A supervisor's circles come from the same scope rows as
/// the supervisor portal (no rows means every circle there, and so here).
/// </summary>
public sealed class RoomHostAuthority(NpgsqlDataSource db)
{
    public async Task<HostRights> LoadAsync(ClaimsPrincipal principal, CancellationToken ct)
    {
        var teacherId = LiveKitRoomEndpoints.ReadCaller(principal).TeacherId;
        if (principal.HasClaim("permission", "users.manage"))
            return new HostRights(principal, teacherId, AccessScope.AllScope);
        if (!LiveKitRoomPolicy.HasScopedHostPermission(principal))
            return new HostRights(principal, teacherId, null);
        await using var connection = await db.OpenConnectionAsync(ct);
        return new HostRights(principal, teacherId, await ScopeLoader.LoadAsync(connection, principal, ct));
    }

    public async Task<bool> IsHostAsync(
        ClaimsPrincipal principal, Guid circleId, Guid? circleTeacherId, CancellationToken ct) =>
        (await LoadAsync(principal, ct)).Hosts(circleId, circleTeacherId);
}
