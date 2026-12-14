using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Auditing.Features.AuditActions;
using Dar.Modules.Auditing.Features.Trash;

namespace Dar.Modules.Auditing.Features;

/// <summary>
/// The write side of the audit log and the trash, on the same URLs, JSON, statuses and Arabic messages as the legacy API: the trash
/// list, move, restore, purge and purge-expired (trash.manage), restoring the values before an audited change (audit.restore) and the
/// browser's own audit events. A restricted account only reaches records of its own circles and teachers.
/// </summary>
public static class AuditTrashEndpoints
{
    public static IEndpointRouteBuilder MapAuditTrashWrites(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/trash", ListAsync).RequireAuthorization("trash.manage")
            .Produces<List<TrashItem>>(StatusCodes.Status200OK).WithName("ListTrash").WithTags("auditing");

        app.MapPost("/api/admin/trash", (TrashCreateRequest request, ClaimsPrincipal principal, TrashMoveHandler handler, CancellationToken ct) => handler.MoveAsync(request, principal, ct))
            .RequireAuthorization("trash.manage").AddEndpointFilter<TrashBodyScopeFilter>()
            .Produces<TrashMoved>(StatusCodes.Status200OK).Refusals().WithName("MoveToTrash").WithTags("auditing");

        app.MapPost("/api/admin/trash/{id:guid}/restore", (Guid id, ClaimsPrincipal principal, TrashRestoreHandler handler, CancellationToken ct) => handler.RestoreAsync(id, principal, ct))
            .RequireAuthorization("trash.manage").AddEndpointFilter<TrashItemScopeFilter>()
            .Produces<TrashRestored>(StatusCodes.Status200OK).Refusals().WithName("RestoreFromTrash").WithTags("auditing");

        app.MapDelete("/api/admin/trash/{id:guid}", (Guid id, ClaimsPrincipal principal, TrashPurgeHandler handler, CancellationToken ct) => handler.PurgeAsync(id, principal, ct))
            .RequireAuthorization("trash.manage", "users.manage").AddEndpointFilter<TrashItemScopeFilter>()
            .Produces<TrashPurged>(StatusCodes.Status200OK).Refusals().WithName("PurgeTrashItem").WithTags("auditing");

        app.MapPost("/api/admin/trash/purge-expired", async (TrashPurgeExpiredService service, CancellationToken ct) =>
            {
                await service.PurgeAsync(ct);
                return Results.Ok(new PurgeExpiredResult(true));
            })
            .RequireAuthorization("trash.manage")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<PurgeExpiredResult>(StatusCodes.Status200OK).WithName("PurgeExpiredTrash").WithTags("auditing");

        app.MapPost("/api/admin/audit-log/{id:long}/restore-before", (long id, ClaimsPrincipal principal, AuditRestoreHandler handler, CancellationToken ct) => handler.RestoreBeforeAsync(id, principal, ct))
            .RequireAuthorization("audit.restore").AddEndpointFilter<AuditRestoreScopeFilter>()
            .Produces<AuditRestored>(StatusCodes.Status200OK).Refusals().WithName("RestoreAuditBefore").WithTags("auditing");

        app.MapPost("/api/admin/audit-events", (AuditEventRequest request, ClaimsPrincipal principal, AuditEventHandler handler, CancellationToken ct) => handler.LogAsync(request, principal, ct))
            .RequireAuthorization()
            .Produces<AuditEventLogged>(StatusCodes.Status200OK).Produces<ApiMessage>(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status403Forbidden).WithName("LogAuditEvent").WithTags("auditing");
        return app;
    }

    private static RouteHandlerBuilder Refusals(this RouteHandlerBuilder builder) => builder
        .Produces<ApiMessage>(StatusCodes.Status400BadRequest).Produces(StatusCodes.Status403Forbidden)
        .Produces(StatusCodes.Status404NotFound).Produces<ApiMessage>(StatusCodes.Status409Conflict);

    private static async Task<IResult> ListAsync(int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal, TrashReader reader, CancellationToken ct)
    {
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var (rows, total) = await reader.ListAsync(principal, paging, paged, ct);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(rows);
    }
}
