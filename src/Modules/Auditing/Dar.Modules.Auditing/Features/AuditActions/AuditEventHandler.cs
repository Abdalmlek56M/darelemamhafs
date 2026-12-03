using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Auditing.Features.AuditActions;

/// <summary>Body of POST /api/admin/audit-events: what the browser reports (an export, a report, a data reset).</summary>
public sealed record AuditEventRequest(string ActionCode, string EntityType, Guid? EntityId, JsonElement? Details);

public sealed record AuditEventLogged(long Id, bool Logged);

/// <summary>
/// POST /api/admin/audit-events: records a browser-side action (report, export, reset) in the audit log. Only four action codes and six
/// entity types are accepted, the details are cleaned (fixed field names, plain values, 300 characters) and each action needs its own
/// permission (data.reset: trash.manage; export.*: exports.manage; report.create: any of the read or export permissions).
/// </summary>
public sealed class AuditEventHandler(NpgsqlDataSource db)
{
    private static readonly string[] Allowed = ["report.create", "export.json", "export.xml", "data.reset"];
    private static readonly string[] ReportPermissions = ["exports.manage", "attendance.read", "attendance.edit", "students.read", "teachers.read", "circles.read", "finance.read"];

    public async Task<IResult> LogAsync(AuditEventRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!Allowed.Contains(request.ActionCode, StringComparer.Ordinal)) return Results.BadRequest(new ApiMessage("نوع العملية المطلوب تسجيلها غير مدعوم."));
        if (!IsPermitted(request.ActionCode, principal)) return Results.Forbid();
        if (!ClientAuditEvent.IsAllowedEntityType(request.EntityType)) return Results.BadRequest(new ApiMessage("نوع السجل غير صحيح."));
        if (ClientAuditEvent.TryClean(request.Details) is not { } details) return Results.BadRequest(new ApiMessage("تفاصيل سجل العملية غير مقبولة."));
        var id = await AuditLogWriter.WriteAsync(db, AuditActor.IdOf(principal), principal.FindFirstValue("display_name") ?? "حساب غير معروف",
            request.ActionCode, request.EntityType, request.EntityId, detailsJson: details,
            requestPath: "/api/admin/audit-events", httpMethod: "POST", cancellationToken: ct);
        return Results.Ok(new AuditEventLogged(id, true));
    }

    private static bool IsPermitted(string actionCode, ClaimsPrincipal principal) => actionCode switch
    {
        "data.reset" => principal.HasClaim("permission", "trash.manage"),
        _ when actionCode.StartsWith("export.", StringComparison.Ordinal) => principal.HasClaim("permission", "exports.manage"),
        _ => ReportPermissions.Any(code => principal.HasClaim("permission", code))
    };
}
