namespace Dar.Common.Permissions;

/// <summary>
/// The one rule for editing another person's account: you may change an account only if you hold
/// every permission that account holds. Both hosts use it for editing, access, deactivation, e-mail
/// and for the permission bundles given to new accounts. Pure code: no database, no HTTP.
/// </summary>
public static class AccountAuthority
{
    public const string DeniedMessage = "لا يمكنك تعديل حساب صلاحياته أعلى من صلاحياتك.";

    /// <summary>Codes in <paramref name="wanted"/> that the actor does not hold (empty when allowed).</summary>
    public static IReadOnlyList<string> NotHeld(IEnumerable<string> actorCodes, IEnumerable<string> wanted)
    {
        var held = new HashSet<string>(actorCodes, StringComparer.Ordinal);
        return wanted.Distinct(StringComparer.Ordinal).Where(code => !held.Contains(code)).OrderBy(code => code, StringComparer.Ordinal).ToArray();
    }

    /// <summary>True when the actor holds every permission of the target account.</summary>
    public static bool CanManage(IEnumerable<string> actorCodes, IEnumerable<string> targetCodes) =>
        NotHeld(actorCodes, targetCodes).Count == 0;

    /// <summary>The actor may always act on their own account (other safeguards still apply there).</summary>
    public static bool CanManage(Guid actorId, IEnumerable<string> actorCodes, Guid targetId, IEnumerable<string> targetCodes) =>
        actorId == targetId || CanManage(actorCodes, targetCodes);
}
