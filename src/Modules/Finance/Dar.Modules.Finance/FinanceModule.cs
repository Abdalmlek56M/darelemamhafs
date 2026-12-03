using Dar.Modules.Finance.Features.ChargeAudit;
using Dar.Modules.Finance.Features.Charges;
using Dar.Modules.Finance.Features.CollectionReports;
using Dar.Modules.Finance.Features.Collections;
using Dar.Modules.Finance.Features.Expenses;
using Dar.Modules.Finance.Features.FinanceEntryOptions;
using Dar.Modules.Finance.Features.Payments;
using Dar.Modules.Finance.Features.Receipts;
using Dar.Modules.Finance.Features.ProfitSummary;
using Dar.Modules.Finance.Features.TeacherAttendanceSummary;
using Dar.Modules.Finance.Persistence;

namespace Dar.Modules.Finance;

/// <summary>
/// The finance routes of the legacy retirement, on the same URLs and with the same JSON as the legacy API: the read-only routes of
/// Wave 1 (<c>/api/collections</c>, <c>/api/summary/*</c>, ...) and the money writes of Wave 5 (charges, payments, voids, expenses,
/// saved collection reports). The receipt routes stay on the legacy host until the media wave.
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
        services.AddScoped<ChargeBalanceRepository>();
        services.AddScoped<ChargeWriteRepository>();
        services.AddScoped<PaymentWriteRepository>();
        services.AddScoped<MoneyVoidRepository>();
        services.AddScoped<OperatingExpenseRepository>();
        services.AddScoped<AdvertisingExpenseRepository>();
        services.AddScoped<ChargeCreateHandler>();
        services.AddScoped<ChargeUpdateHandler>();
        services.AddScoped<ChargeVoidHandler>();
        services.AddScoped<PaymentCreateHandler>();
        services.AddScoped<PaymentVoidHandler>();
        services.AddScoped<ReceiptRepository>();
        services.AddScoped<ReceiptUploadHandler>();
        services.AddScoped<ReceiptDownloadHandler>();
        services.AddScoped<OperatingExpenseHandler>();
        services.AddScoped<AdvertisingExpenseHandler>();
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
        app.MapChargeWrites();
        app.MapPaymentWrites();
        app.MapReceipts();
        app.MapExpenses();
        app.MapCollectionReportCreate();
        return app;
    }
}
