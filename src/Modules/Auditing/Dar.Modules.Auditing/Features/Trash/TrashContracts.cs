using System.Text.Json;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>Body of POST /api/admin/trash: one record, named by its type (as the screens name it) and id.</summary>
public sealed record TrashCreateRequest(string? EntityType, Guid EntityId);

/// <summary>One open trash item (GET /api/admin/trash). The display name and snapshot hide money for readers without finance.read.</summary>
public sealed record TrashItem(
    Guid Id, string EntityType, Guid EntityId, string DisplayName, string DeletedByName, DateTimeOffset DeletedAt,
    DateTimeOffset ExpiresAt, DateTimeOffset? PurgedAt, string? PurgeError, JsonElement? RecordSnapshot);

public sealed record TrashMoved(Guid Id, Guid EntityId, int ExpiresAfterDays, string Message);

public sealed record TrashRestored(bool Restored, string Message);

public sealed record TrashPurged(bool Purged, string Message);

public sealed record PurgeExpiredResult(bool Ok);

/// <summary>A trash row as the move, restore and purge steps need it.</summary>
public sealed record TrashRecord(Guid Id, string EntityType, Guid EntityId, string DisplayName, Guid? ParentTrashId);

/// <summary>A child record that moves to the trash, or comes back, together with its parent.</summary>
public sealed record RelatedRecord(string Type, string Table, Guid Id);
