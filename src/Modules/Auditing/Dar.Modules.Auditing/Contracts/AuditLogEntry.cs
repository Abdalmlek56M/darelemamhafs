using System.Text.Json;

namespace Dar.Modules.Auditing.Contracts;

/// <summary>One row of the append-only audit log, as the admin screen reads it.</summary>
public sealed record AuditLogEntry(
    long Id, Guid? ActorUserId, string ActorName, string ActionCode, string EntityType, Guid? EntityId,
    DateTimeOffset OccurredAt, JsonElement? Details, JsonElement? BeforeData, JsonElement? AfterData,
    bool CanRestore, DateTimeOffset? RestoredAt);
