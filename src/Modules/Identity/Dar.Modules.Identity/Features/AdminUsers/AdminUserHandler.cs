using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Identity.Features.AdminUsers;

/// <summary>
/// The writes of the users screen (create, update, access, disable) with the legacy order of checks and the legacy answers. The
/// password hash format is the shared one (no re-hash of existing accounts); nothing here grants a permission by itself.
/// </summary>
public sealed class AdminUserHandler(NpgsqlDataSource db, AdminUserGuards guards)
{
    private const string TeacherTaken = "هذه المعلمة مرتبطة بحساب آخر.";
    private const string UsernameTaken = "اسم المستخدم مستخدم بالفعل.";
    private const string EmailTaken = "البريد الإلكتروني مستخدم بالفعل لحساب آخر.";

    private static IResult UniqueConflict(PostgresException ex) =>
        AdminUserGuards.Conflict(
            ex.ConstraintName == "ux_app_users_teacher_id" ? TeacherTaken
            : ex.ConstraintName is not null && ex.ConstraintName.Contains("email", StringComparison.OrdinalIgnoreCase) ? EmailTaken
            : UsernameTaken);

    private static (string RoleCode, string[] Permissions) ResolveRoleAndPermissions(AdminUserWriteRequest request)
    {
        var roleDef = SystemRoles.Find(request.RoleCode);
        var perms = request.PermissionCodes is { Length: > 0 }
            ? request.PermissionCodes.Distinct(StringComparer.Ordinal).ToArray()
            : roleDef?.DefaultPermissions ?? request.PermissionCodes ?? [];
        var roleCode = roleDef?.Code ?? SystemRoles.InferFromPermissions(perms);
        return (roleCode, perms);
    }

    private static string? NormalizeEmail(string? raw) =>
        string.IsNullOrWhiteSpace(raw) ? null : raw.Trim().ToLowerInvariant();

    public async Task<IResult> CreateAsync(AdminUserWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (AdminUserRules.CreateErrors(request) is { } credentials) return Results.ValidationProblem(credentials);
        var (roleCode, perms) = ResolveRoleAndPermissions(request);
        if (AdminUserRules.PermissionListErrors(perms) is { } listErrors) return Results.ValidationProblem(listErrors);
        if (await guards.GrantableAsync(principal, null, perms, ct) is { } grant) return grant;
        if (await guards.TeacherLinkAsync(null, request.TeacherId, ct) is { } link) return link;
        if (AdminUserRules.LockReasonErrors(request.IsLocked, request.LockReason) is { } reason) return Results.ValidationProblem(reason);
        if (AdminUserRules.GenderErrors(request.Gender, out var gender) is { } genderErrors) return Results.ValidationProblem(genderErrors);
        var email = NormalizeEmail(request.Email);
        var id = Guid.NewGuid();
        var (scopeError, scope) = await guards.ResolveScopeAsync(request.ScopeCircleIds, request.ScopeTeacherIds, ct);
        if (scopeError is not null) return scopeError;
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            await AdminUserWriter.InsertAsync(connection, tx, id, request, gender, roleCode, email, ct);
            await AdminUserWriter.EnsureStudentForAdminUserAsync(connection, tx, id, request.DisplayName, gender, roleCode, request.StudentId, ct);
            await AdminUserWriter.ReplacePermissionsAsync(connection, tx, id, perms, ct);
            await AdminUserWriter.ReplaceScopesAsync(connection, tx, id, AuditActor.IdOrEmpty(principal), scope, ct);
            await AdminUserWriter.ReplaceGuardianStudentsAsync(connection, tx, id, request.GuardianStudentIds, ct);
            await tx.CommitAsync(ct);
            var username = request.Username.Trim().ToLowerInvariant();
            return Results.Created($"/api/admin/users/{id}", new CreatedAdminUser(
                id, username, request.DisplayName.Trim(), true, request.IsLocked, request.TeacherId, gender, perms, roleCode, email));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await tx.RollbackAsync(ct);
            return UniqueConflict(ex);
        }
    }

    public async Task<IResult> UpdateAsync(Guid id, AdminUserWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (AdminUserRules.NameErrors(request) is { } names) return Results.ValidationProblem(names);
        var (roleCode, perms) = ResolveRoleAndPermissions(request);
        if (AdminUserRules.PermissionListErrors(perms) is { } listErrors) return Results.ValidationProblem(listErrors);
        if (await guards.GrantableAsync(principal, id, perms, ct) is { } grant) return grant;
        if (await guards.AuthorityOverAsync(principal, id, ct) is { } authority) return authority;
        if (await SelfOrLastManagerRefusalAsync(principal, id, request, perms, ct) is { } refusal) return refusal;
        if (AdminUserRules.NewPasswordErrors(request.Password) is { } password) return Results.ValidationProblem(password);
        if (AdminUserRules.GenderErrors(request.Gender, out var gender) is { } genderErrors) return Results.ValidationProblem(genderErrors);

        var email = NormalizeEmail(request.Email);
        var replaceScopes = request.ScopeCircleIds is not null || request.ScopeTeacherIds is not null;
        var (accessError, scope) = await guards.AccessAsync(principal, id, request.IsLocked, request.LockReason, request.TeacherId, request.ScopeCircleIds, request.ScopeTeacherIds, ct);
        if (accessError is not null) return accessError;

        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            if (!await AdminUserWriter.UpdateAsync(connection, tx, id, request, gender, roleCode, email, ct)) return Results.NotFound();
            var effectiveStudentId = await AdminUserWriter.EnsureStudentForAdminUserAsync(connection, tx, id, request.DisplayName, gender, roleCode, request.StudentId, ct);
            await AdminUserWriter.SyncLinkedPersonAsync(connection, tx, effectiveStudentId, request.TeacherId, request.DisplayName, gender, ct);
            await AdminUserWriter.ReplacePermissionsAsync(connection, tx, id, perms, ct);
            await AdminUserWriter.ReplaceGuardianStudentsAsync(connection, tx, id, request.GuardianStudentIds, ct, roleCode);
            var access = new AdminUserAccessRequest(request.TeacherId, request.IsLocked, request.LockReason);
            if (!await AdminUserWriter.ApplyAccessAsync(connection, tx, principal, id, access, scope, replaceScopes, ct)) return Results.NotFound();
            await tx.CommitAsync(ct);
            return Results.Ok(new UpdatedAdminUser(id, request.Username.Trim().ToLowerInvariant(), request.DisplayName.Trim(), request.IsActive, gender, perms, roleCode, email));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await tx.RollbackAsync(ct);
            return UniqueConflict(ex);
        }
    }

    /// <summary>Your own account may not be disabled or lose users.manage, and the last manager account is kept.</summary>
    private async Task<IResult?> SelfOrLastManagerRefusalAsync(ClaimsPrincipal principal, Guid id, AdminUserWriteRequest request, string[] perms, CancellationToken ct)
    {
        var own = AuditActor.IdOrEmpty(principal) == id;
        var keeps = AdminUserRules.KeepsUserManager(perms);
        if (own && !request.IsActive) return AdminUserGuards.Conflict("لا يمكنك تعطيل حسابك الحالي. استخدم حساب مدير آخر.");
        if (own && !keeps) return AdminUserGuards.Conflict("لا يمكنك إزالة صلاحية إدارة الحسابات من حسابك الحالي. استخدم حساب مدير آخر.");
        if ((!request.IsActive || !keeps) && await guards.IsLastManagerAsync(id, ct))
            return AdminUserGuards.Conflict("لا يمكن تعطيل آخر حساب مدير أو إزالة صلاحية إدارة الحسابات منه. أضف مديرًا آخر أولًا.");
        return null;
    }

    public async Task<IResult> UpdateAccessAsync(Guid id, AdminUserAccessRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (await guards.AuthorityOverAsync(principal, id, ct) is { } authority) return authority;
        var (accessError, scope) = await guards.AccessAsync(principal, id, request.IsLocked, request.LockReason, request.TeacherId, request.ScopeCircleIds, request.ScopeTeacherIds, ct);
        if (accessError is not null) return accessError;
        var replaceScopes = request.ScopeCircleIds is not null || request.ScopeTeacherIds is not null;
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            if (!await AdminUserWriter.ApplyAccessAsync(connection, tx, principal, id, request, scope, replaceScopes, ct)) return Results.NotFound();
            await tx.CommitAsync(ct);
            return Results.Ok(new UpdatedUserAccess(id, request.IsLocked, request.TeacherId, request.IsLocked ? request.LockReason?.Trim() : null));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await tx.RollbackAsync(ct);
            return AdminUserGuards.Conflict(TeacherTaken);
        }
    }

    public async Task<IResult> DeactivateAsync(Guid id, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (AuditActor.IdOrEmpty(principal) == id) return AdminUserGuards.Conflict("لا يمكنك تعطيل حسابك الحالي.");
        if (await guards.AuthorityOverAsync(principal, id, ct) is { } authority) return authority;
        if (await guards.IsLastManagerAsync(id, ct)) return AdminUserGuards.Conflict("لا يمكن تعطيل آخر حساب مدير. أضف مديرًا آخر أولًا.");
        return await AdminUserWriter.DeactivateAsync(db, id, ct) ? Results.Ok(new DeactivatedAdminUser(id, false)) : Results.NotFound();
    }
}
