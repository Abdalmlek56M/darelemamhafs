using System.Security.Claims;
using Dar.Common.Audit;
using Npgsql;

namespace Dar.Modules.Attendance.Features.AdminRequests;

/// <summary>The audit row every admin request action writes: same entity, same path (the review path), in the action's transaction.</summary>
internal static class AdminRequestAudit
{
    public static Task WriteAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, ClaimsPrincipal principal,
        string action, string entityType, Guid entityId, string detailsJson, Guid requestId, CancellationToken ct) =>
        AuditLogWriter.WriteAsync(connection, transaction, AuditActor.IdOf(principal), principal.FindFirst("display_name")?.Value,
            action, entityType, entityId,
            detailsJson: detailsJson, requestPath: $"/api/admin/requests/{requestId}/review", httpMethod: "POST",
            cancellationToken: ct);
}
