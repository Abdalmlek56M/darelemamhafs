namespace Dar.Modules.Auditing.Features.SystemAdmin;

/// <summary>One row of GET /api/admin/backups (same JSON as the legacy API).</summary>
public sealed record BackupRow(Guid Id, string FileName, string Scopes, string Format, string Status, long? SizeBytes,
    DateTimeOffset StartedAt, DateTimeOffset? CompletedAt, string CreatedByName, string? ErrorMessage);

public sealed record BackupCreateRequest(string[]? Scopes);

public sealed record BackupCreatedResult(Guid Id, string FileName, string ScopeCodes, long SizeBytes, DateTimeOffset CreatedAt);

/// <summary>The export document of GET /api/admin/export.</summary>
public sealed record ExportDocument(string SchoolName, DateTimeOffset GeneratedAt, string Scope, string? EntityType, Guid? EntityId,
    IReadOnlyDictionary<string, System.Text.Json.JsonElement> Sections);

public sealed record NotificationRow(Guid Id, string Category, string Status, string Severity, string Title, string Body, string? ActionUrl,
    DateTimeOffset CreatedAt, DateTimeOffset? ResolvedAt, string? ResolutionNote, DateTimeOffset? ReadAt);

public sealed record NotificationCounts(int Open, int Unread, int Resolved);

public sealed record NotificationList(NotificationCounts Counts, IReadOnlyList<NotificationRow> Notifications);

public sealed record NotificationRead(Guid Id, bool Read);

public sealed record NotificationsReadAll(int Read);

public sealed record NotificationResolveRequest(string? Note);

public sealed record NotificationResolved(Guid Id, string Status, bool AlreadyResolved);
