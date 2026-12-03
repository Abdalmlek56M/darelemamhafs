using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Permissions;

namespace Dar.Modules.Identity.Features.AdminUsers;

/// <summary>
/// The rules that decide whether a change to an account may happen, with the legacy answers: you cannot grant a permission you do
/// not hold (A9), cannot change an account stronger than yours (SEC-03), and a teacher can be linked to one account only.
/// Each check returns the refusal to send, or null when the change may go on.
/// </summary>
public sealed class AdminUserGuards(AdminUserReader reader)
{
    private static IResult Forbidden(string message) => Results.Json(new ApiMessage(message), statusCode: StatusCodes.Status403Forbidden);

    public static IResult Conflict(string message) => Results.Conflict(new ApiMessage(message));

    public static IResult Invalid(string field, string message) => Results.ValidationProblem(AdminUserRules.Problem(field, message));

    /// <summary>A users.manage holder may only grant codes they hold. On update, codes the account already has are not checked again.</summary>
    public async Task<IResult?> GrantableAsync(ClaimsPrincipal principal, Guid? targetId, string[]? codes, CancellationToken ct)
    {
        if (codes is null || codes.Length == 0) return null;
        var notHeld = codes.Distinct(StringComparer.Ordinal).Where(code => !principal.HasClaim("permission", code)).ToArray();
        if (notHeld.Length == 0) return null;
        if (targetId is Guid id)
        {
            var current = new HashSet<string>(await reader.PermissionsOfAsync(id, ct), StringComparer.Ordinal);
            notHeld = notHeld.Where(code => !current.Contains(code)).ToArray();
            if (notHeld.Length == 0) return null;
        }
        return Forbidden("لا يمكنك منح صلاحيات لا تملكها: " + string.Join("، ", notHeld));
    }

    /// <summary>The actor must hold every permission the target holds (own account: always allowed here).</summary>
    public async Task<IResult?> AuthorityOverAsync(ClaimsPrincipal principal, Guid targetId, CancellationToken ct)
    {
        if (AuditActor.IdOrEmpty(principal) == targetId) return null;
        var target = await reader.PermissionsOfAsync(targetId, ct);
        var actor = principal.FindAll("permission").Select(claim => claim.Value);
        return AccountAuthority.CanManage(actor, target) ? null : Forbidden(AccountAuthority.DeniedMessage);
    }

    public async Task<IResult?> TeacherLinkAsync(Guid? userId, Guid? teacherId, CancellationToken ct)
    {
        if (teacherId is not Guid teacher) return null;
        if (!await reader.TeacherIsLinkableAsync(teacher, ct)) return Invalid("teacherId", "المعلمة غير موجودة أو مؤرشفة.");
        return await reader.TeacherLinkedElsewhereAsync(teacher, userId, ct) ? Conflict("هذه المعلمة مرتبطة بحساب آخر.") : null;
    }

    /// <summary>Keeps only live circles and teachers; a trashed id is ignored, an id that never existed is an error.</summary>
    public async Task<(IResult? Error, ScopeSelection Scope)> ResolveScopeAsync(Guid[]? circleIds, Guid[]? teacherIds, CancellationToken ct)
    {
        var circles = await reader.LiveIdsAsync("circles", (circleIds ?? []).Distinct().ToArray(), ct);
        if (circles is null) return (Invalid("scopeCircleIds", "بعض الحلقات المحددة غير موجودة."), ScopeSelection.None);
        var teachers = await reader.LiveIdsAsync("teachers", (teacherIds ?? []).Distinct().ToArray(), ct);
        if (teachers is null) return (Invalid("scopeTeacherIds", "بعض المعلمات المحددة غير موجودة."), ScopeSelection.None);
        return (null, new ScopeSelection(circles, teachers));
    }

    /// <summary>Checks that apply before any write that carries access settings (lock, teacher link, scope).</summary>
    public async Task<(IResult? Error, ScopeSelection Scope)> AccessAsync(
        ClaimsPrincipal principal, Guid id, bool isLocked, string? lockReason, Guid? teacherId, Guid[]? circleIds, Guid[]? teacherIds, CancellationToken ct)
    {
        if (AuditActor.IdOrEmpty(principal) == id && isLocked)
            return (Conflict("لا يمكنك قفل حسابك الحالي. استخدم حساب مدير آخر."), ScopeSelection.None);
        if (AdminUserRules.LockReasonErrors(isLocked, lockReason) is { } reasonErrors)
            return (Results.ValidationProblem(reasonErrors), ScopeSelection.None);
        if (await TeacherLinkAsync(id, teacherId, ct) is { } linkError) return (linkError, ScopeSelection.None);
        return await ResolveScopeAsync(circleIds, teacherIds, ct);
    }

    /// <summary>True when the account is the last active one that can manage users (it may not be disabled or lose that permission).</summary>
    public async Task<bool> IsLastManagerAsync(Guid id, CancellationToken ct) =>
        await reader.IsActiveUserManagerAsync(id, ct) && !await reader.HasOtherActiveUserManagerAsync(id, ct);
}
