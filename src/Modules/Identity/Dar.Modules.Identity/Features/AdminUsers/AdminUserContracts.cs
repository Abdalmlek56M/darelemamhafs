namespace Dar.Modules.Identity.Features.AdminUsers;

/// <summary>One account in the users screen (GET /api/admin/users). Property order is the legacy JSON order.</summary>
public sealed record AdminUserResponse(
    Guid Id, string Username, string DisplayName, bool IsActive, bool IsLocked, Guid? TeacherId, string? LockReason,
    DateTimeOffset CreatedAt, string[] PermissionCodes, Guid[] ScopeCircleIds, Guid[] ScopeTeacherIds, string? Gender);

/// <summary>Body of POST and PUT /api/admin/users. The scope lists stay null when the caller does not touch the scope.</summary>
public sealed record AdminUserWriteRequest(
    string Username, string DisplayName, string? Password, bool IsActive, string[] PermissionCodes, Guid? TeacherId = null,
    bool IsLocked = false, string? LockReason = null, string? Gender = null, Guid[]? ScopeCircleIds = null, Guid[]? ScopeTeacherIds = null);

/// <summary>Body of PUT /api/admin/users/{id}/access: lock, teacher link and (optionally) the scope.</summary>
public sealed record AdminUserAccessRequest(
    Guid? TeacherId, bool IsLocked, string? LockReason, Guid[]? ScopeCircleIds = null, Guid[]? ScopeTeacherIds = null);

public sealed record CreatedAdminUser(
    Guid Id, string Username, string DisplayName, bool IsActive, bool IsLocked, Guid? TeacherId, string? Gender, string[] PermissionCodes);

public sealed record UpdatedAdminUser(Guid Id, string Username, string DisplayName, bool IsActive, string? Gender, string[] PermissionCodes);

public sealed record UpdatedUserAccess(Guid Id, bool IsLocked, Guid? TeacherId, string? LockReason);

public sealed record DeactivatedAdminUser(Guid Id, bool IsActive);

/// <summary>The circles and teachers an account is limited to (empty lists = no scope rows).</summary>
public sealed record ScopeSelection(Guid[] Circles, Guid[] Teachers)
{
    public static ScopeSelection None { get; } = new([], []);
}
