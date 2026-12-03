using Dar.Modules.Auditing.Features;
using Dar.Modules.Auditing.Features.AuditActions;
using Dar.Modules.Auditing.Features.AuditLog;
using Dar.Modules.Auditing.Features.ResetCandidates;
using Dar.Modules.Auditing.Features.Trash;
using Dar.Modules.Auditing.Features.SystemAdmin;
using Dar.Modules.Auditing.Persistence;

namespace Dar.Modules.Auditing;

/// <summary>
/// Audit log and data-reset lists, moved from the legacy API on the same URLs and with the same JSON
/// (Wave 1 deferred reads) and, from Wave 6, the trash, restore-before and audit-event writes.
/// </summary>
public static class AuditingModule
{
    public static IServiceCollection AddAuditingModule(this IServiceCollection services, IConfiguration? configuration = null)
    {
        services.AddScoped<AuditLogRepository>();
        services.AddScoped<ResetCandidatesRepository>();
        services.AddScoped<TrashReader>();
        services.AddScoped<TrashMoveHandler>();
        services.AddScoped<TrashRestoreHandler>();
        services.AddScoped<TrashPurgeHandler>();
        services.AddScoped<TrashPurgeExpiredService>();
        services.AddScoped<AuditRestoreHandler>();
        services.AddScoped<AuditEventHandler>();
        services.AddSingleton<BackupRootResolver>();
        services.AddScoped<BackupCreator>();
        services.AddScoped<ExportHandler>();
        services.AddScoped<NotificationStore>();
        if (configuration?.GetValue<bool>("Trash:AutoPurge:Enabled") == true)
        {
            services.AddSingleton(TrashPurgeSchedule.From(configuration.GetValue<int?>("Trash:PurgeIntervalMinutes")));
            services.AddHostedService<TrashPurgeWorker>();
        }
        return services;
    }

    public static IEndpointRouteBuilder MapAuditingEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapAuditLog();
        app.MapResetCandidates();
        app.MapAuditTrashWrites();
        app.MapSystemAdmin();
        return app;
    }
}
