using System.Security.Claims;
using Dar.Common.Permissions;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>What the database says today about the account that holds a host seat.</summary>
public sealed record HostSeatFacts(
    bool AccountActive,
    bool AccountLocked,
    string[] Permissions,
    Guid? AccountTeacherId,
    Guid CircleId,
    Guid? CircleTeacherId,
    AccessScope Scope);

/// <summary>
/// Re-asks the one hosting rule (<see cref="LiveKitRoomPolicy.IsHostUser"/>) for a seat that was
/// granted earlier, so a restricted, locked or disabled account does not keep its host seat.
/// </summary>
public static class HostSeatJudge
{
    public static bool StillHost(HostSeatFacts facts)
    {
        if (!facts.AccountActive || facts.AccountLocked) return false;
        var claims = facts.Permissions.Select(code => new Claim("permission", code)).ToList();
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "database"));
        return LiveKitRoomPolicy.IsHostUser(principal, facts.CircleId, facts.CircleTeacherId, facts.AccountTeacherId, facts.Scope);
    }
}
