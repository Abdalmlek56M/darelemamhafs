using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;

namespace Dar.Modules.Finance.Features.CollectionReports;

/// <summary>
/// POST /api/collection-reports (finance.create): freeze the collection sheet of a month (every row and the totals) as a saved
/// report. As in legacy a restricted account is refused (a report covers the whole school). Same JSON, statuses and Arabic messages.
/// </summary>
public static class CollectionReportCreateEndpoint
{
    private const string SchoolName = "دار الإمام حفص للقرآن والتجويد";

    public static IEndpointRouteBuilder MapCollectionReportCreate(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/collection-reports", CreateAsync)
            .RequireAuthorization("finance.create")
            .RequireAuthorization("finance.read")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<CreatedCollectionReport>(StatusCodes.Status201Created)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("CreateCollectionReport").WithTags("finance");
        return app;
    }

    private static async Task<IResult> CreateAsync(
        CollectionReportCreateRequest request, ClaimsPrincipal principal, CollectionsRepository collections, CollectionReportsRepository reports, CancellationToken ct)
    {
        if (!BillingMonth.TryParse(request.BillingMonth, out var month)) return BillingMonth.Invalid("billingMonth");
        var (rows, _) = await collections.LoadAsync(principal, month, null, ct);
        var title = string.IsNullOrWhiteSpace(request.Title) ? $"تقرير تحصيل {month:yyyy-MM}" : request.Title.Trim();
        var created = await reports.InsertAsync(title, month, Snapshot(month, rows), AuditActor.IdOrEmpty(principal), ct);
        return Results.Created($"/api/collection-reports/{created.Id}", created);
    }

    private static string Snapshot(DateOnly month, CollectionRow[] rows) => JsonSerializer.Serialize(new
    {
        schoolName = SchoolName,
        billingMonth = month,
        generatedAt = DateTimeOffset.UtcNow,
        rows,
        totalDue = rows.Sum(x => x.AmountDue),
        totalPaid = rows.Sum(x => x.PaidAmount),
        totalBalance = rows.Sum(x => x.Balance),
        rowCount = rows.Length
    }, new JsonSerializerOptions(JsonSerializerDefaults.Web));
}
