using Dar.Modules.Auditing.Features.AuditLog;
using Dar.Modules.Auditing.Features.ResetCandidates;
using Dar.Modules.Auditing.Persistence;

namespace Dar.Modules.Auditing;

/// <summary>
/// Audit log and data-reset lists, moved from the legacy API on the same URLs and with the same JSON
/// (Wave 1 deferred reads). Writes (restore-before, trash, audit events) stay in the legacy host for now.
/// </summary>
public static class AuditingModule
{
    public static IServiceCollection AddAuditingModule(this IServiceCollection services)
    {
        services.AddScoped<AuditLogRepository>();
        services.AddScoped<ResetCandidatesRepository>();
        return services;
    }

    public static IEndpointRouteBuilder MapAuditingEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapAuditLog();
        app.MapResetCandidates();
        return app;
    }
}
