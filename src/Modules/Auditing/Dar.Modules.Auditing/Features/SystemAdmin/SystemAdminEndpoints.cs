using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Auditing.Features.SystemAdmin;

/// <summary>
/// The last legacy-only routes, on the same URLs, JSON, statuses and Arabic messages: backups (list, create with pg_dump, download),
/// the data export and the admin notification centre.
/// </summary>
public static class SystemAdminEndpoints
{
    public static IEndpointRouteBuilder MapSystemAdmin(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/backups", ListBackupsAsync).RequireAuthorization("backup.manage").AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<List<BackupRow>>(StatusCodes.Status200OK).WithName("ListBackups").WithTags("auditing");
        app.MapPost("/api/admin/backups", CreateBackupAsync).RequireAuthorization("backup.manage").AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<BackupCreatedResult>(StatusCodes.Status200OK).ProducesValidationProblem().ProducesProblem(StatusCodes.Status500InternalServerError)
            .WithName("CreateBackup").WithTags("auditing");
        app.MapGet("/api/admin/backups/{id:guid}/download", DownloadBackupAsync).RequireAuthorization("backup.manage").AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces(StatusCodes.Status200OK, contentType: "application/octet-stream").Produces(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound).WithName("DownloadBackup").WithTags("auditing");
        app.MapGet("/api/admin/export", (string? scopes, string? entityType, Guid? entityId, ClaimsPrincipal principal, ExportHandler handler, CancellationToken ct) =>
                handler.ExportAsync(scopes, entityType, entityId, principal, ct))
            .RequireAuthorization("exports.manage").AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<ExportDocument>(StatusCodes.Status200OK).Produces<ApiMessage>(StatusCodes.Status400BadRequest).Produces<ApiMessage>(StatusCodes.Status403Forbidden)
            .WithName("ExportData").WithTags("auditing");

        app.MapGet("/api/admin/notifications", ListNotificationsAsync).RequireAuthorization("dashboard.read")
            .Produces<NotificationList>(StatusCodes.Status200OK).ProducesValidationProblem().Produces(StatusCodes.Status401Unauthorized)
            .WithName("AdminListNotifications").WithTags("auditing");
        app.MapPost("/api/admin/notifications/{id:guid}/read", ReadAsync).RequireAuthorization("dashboard.read")
            .Produces<NotificationRead>(StatusCodes.Status200OK).Produces(StatusCodes.Status404NotFound).WithName("AdminReadNotification").WithTags("auditing");
        app.MapPost("/api/admin/notifications/read-all", ReadAllAsync).RequireAuthorization("dashboard.read")
            .Produces<NotificationsReadAll>(StatusCodes.Status200OK).WithName("AdminReadAllNotifications").WithTags("auditing");
        app.MapPost("/api/admin/notifications/{id:guid}/resolve", ResolveAsync).RequireAuthorization()
            .Produces<NotificationResolved>(StatusCodes.Status200OK).ProducesValidationProblem().Produces<ApiMessage>(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound).Produces<ApiMessage>(StatusCodes.Status409Conflict).WithName("AdminResolveNotification").WithTags("auditing");
        return app;
    }

    private static async Task<IResult> ListBackupsAsync(int? page, int? pageSize, HttpContext http, NpgsqlDataSource db, CancellationToken ct)
    {
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        await using var cmd = db.CreateCommand("SELECT id,backup_file_name,scope_codes,backup_format,status,file_size_bytes,started_at,completed_at,created_by_name,error_message,COUNT(*) OVER() AS total FROM system_backups ORDER BY started_at DESC,id DESC LIMIT @take OFFSET @skip;");
        cmd.Parameters.AddWithValue("take", paged ? paging.PageSize : 100);
        cmd.Parameters.AddWithValue("skip", paged ? paging.Offset : 0L);
        var rows = new List<BackupRow>(); long total = 0;
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                total = r.ReadTotal();
                rows.Add(new BackupRow(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.IsDBNull(5) ? null : r.GetInt64(5),
                    r.GetFieldValue<DateTimeOffset>(6), r.IsDBNull(7) ? null : r.GetFieldValue<DateTimeOffset>(7),
                    r.IsDBNull(8) ? "نسخ احتياطي تلقائي" : r.GetString(8), r.IsDBNull(9) ? null : r.GetString(9)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(rows);
    }

    private static async Task<IResult> CreateBackupAsync(BackupCreateRequest request, ClaimsPrincipal principal, NpgsqlDataSource db, BackupCreator creator, ILogger<BackupCreator> logger, CancellationToken ct)
    {
        try
        {
            var actor = AuditActor.IdOf(principal);
            var name = principal.FindFirstValue("display_name");
            var result = await creator.CreateAsync(request.Scopes ?? ["all"], actor, name, ct);
            await AuditLogWriter.WriteAsync(db, actor, name, "backup.created", "system_backup", result.Id,
                afterJson: JsonSerializer.Serialize(new { result.FileName, result.ScopeCodes, result.SizeBytes, result.CreatedAt }),
                requestPath: "/api/admin/backups", httpMethod: "POST", cancellationToken: ct);
            return Results.Ok(result);
        }
        catch (ArgumentException ex)
        {
            logger.LogWarning(ex, "Invalid backup scopes request.");
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["scopes"] = ["نطاق النسخة الاحتياطية غير صالح. راجع الخيارات المحددة وحاول مرة أخرى."] });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Backup creation failed.");
            return Results.Problem(title: "تعذر إنشاء النسخة الاحتياطية", detail: "حدث خطأ مؤقت في الخادم. حاول مرة أخرى.", statusCode: 500);
        }
    }

    private static async Task<IResult> DownloadBackupAsync(Guid id, NpgsqlDataSource db, BackupRootResolver root, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("SELECT backup_file_name,backup_path FROM system_backups WHERE id=@id AND status='completed';");
        cmd.Parameters.AddWithValue("id", id);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return Results.NotFound();
        var fileName = Path.GetFileName(r.GetString(0));
        var path = Path.GetFullPath(r.GetString(1));
        var backupRoot = Path.GetFullPath(root.Root) + Path.DirectorySeparatorChar;
        if (!path.StartsWith(backupRoot, StringComparison.OrdinalIgnoreCase) || !File.Exists(path))
            return Results.NotFound(new ApiMessage("ملف النسخة الاحتياطية غير موجود في مجلد النسخ المعتمد."));
        return Results.File(path, "application/octet-stream", fileName, enableRangeProcessing: true);
    }

    private static async Task<IResult> ListNotificationsAsync(string? status, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal, NotificationStore store, CancellationToken ct)
    {
        var filter = string.IsNullOrWhiteSpace(status) ? "open" : status.Trim().ToLowerInvariant();
        if (filter is not ("open" or "resolved" or "all"))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["status"] = ["استخدم open أو resolved أو all."] });
        if (AuditActor.IdOf(principal) is not Guid userId) return Results.Unauthorized();
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var (list, total) = await store.ListAsync(filter, userId, principal, paging, paged, ct);
        PaginationHeaderWriter.Write(http.Response, total, paging, list.Notifications.Count, paged);
        return Results.Ok(list);
    }

    private static async Task<IResult> ReadAsync(Guid id, ClaimsPrincipal principal, NotificationStore store, CancellationToken ct)
    {
        if (AuditActor.IdOf(principal) is not Guid userId) return Results.Unauthorized();
        if (!await store.IsVisibleAsync(id, userId, principal, ct)) return Results.NotFound();
        await store.MarkReadAsync(id, userId, ct);
        return Results.Ok(new NotificationRead(id, true));
    }

    private static async Task<IResult> ReadAllAsync(ClaimsPrincipal principal, NotificationStore store, CancellationToken ct)
    {
        if (AuditActor.IdOf(principal) is not Guid userId) return Results.Unauthorized();
        return Results.Ok(new NotificationsReadAll(await store.MarkAllReadAsync(userId, principal, ct)));
    }

    private static async Task<IResult> ResolveAsync(Guid id, NotificationResolveRequest request, ClaimsPrincipal principal, NotificationStore store, CancellationToken ct)
    {
        if (!NotificationStore.CanResolve(principal))
            return Results.Json(new ApiMessage("لا تملك صلاحية إغلاق التنبيهات."), statusCode: StatusCodes.Status403Forbidden);
        if (string.IsNullOrWhiteSpace(request.Note))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["note"] = ["اكتب سبب إغلاق التنبيه."] });
        // The legacy visibility check ran with the authenticated user id; an account without one is refused as not found.
        if (AuditActor.IdOf(principal) is not Guid userId || !await store.IsVisibleAsync(id, userId, principal, ct)) return Results.NotFound();
        return await store.ResolveAsync(id, request.Note.Trim(), principal, ct);
    }
}
