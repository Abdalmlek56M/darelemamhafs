using Dar.Modules.Finance.Features.ChargeAudit;
using Dar.Modules.Finance.Features.CollectionReports;
using Dar.Modules.Finance.Features.Collections;
using Dar.Modules.Finance.Features.FinanceEntryOptions;
using Dar.Modules.Finance.Features.ProfitSummary;
using Dar.Modules.Finance.Features.TeacherAttendanceSummary;
using Dar.Modules.Finance.Persistence;

namespace Dar.Modules.Finance;

/// <summary>
/// Wave 1 of the legacy retirement: the read-only finance routes, on the same URLs and with the
/// same JSON as the legacy API (<c>/api/collections</c>, <c>/api/summary/*</c>, ...).
/// </summary>
public static class FinanceModule
{
    public static IServiceCollection AddFinanceModule(this IServiceCollection services)
    {
        services.AddScoped<CollectionsRepository>();
        services.AddScoped<FinanceEntryOptionsRepository>();
        services.AddScoped<ProfitSummaryRepository>();
        services.AddScoped<CollectionReportsRepository>();
        services.AddScoped<ChargeAuditRepository>();
        services.AddScoped<ProfitSummaryHandler>();
        return services;
    }

    public static IEndpointRouteBuilder MapFinanceEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapListCollections();
        app.MapCollectionsSummary();
        app.MapListFinanceEntryOptions();
        app.MapFinanceEntryOptionsSummary();
        app.MapProfitSummary();
        app.MapTeacherAttendanceSummary();
        app.MapCollectionReportReads();
        app.MapChargeAudit();
        return app;
    }
}
