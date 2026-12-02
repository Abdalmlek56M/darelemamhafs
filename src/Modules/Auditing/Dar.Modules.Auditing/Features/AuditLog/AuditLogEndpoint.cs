using System.Globalization;
using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Auditing.Contracts;
using Dar.Modules.Auditing.Persistence;

namespace Dar.Modules.Auditing.Features.AuditLog;

public static class AuditLogEndpoint
{
    private const int DefaultLimit = 500;
    private const int MaxLimit = 10000;

    /// <summary>
    /// GET /api/admin/audit-log?month=YYYY-MM&amp;limit=N or page/pageSize (audit.read). The log covers the
    /// whole school, so a restricted account is refused as in legacy.
    /// </summary>
    public static IEndpointRouteBuilder MapAuditLog(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/audit-log", async Task<IResult> (
                int? limit, string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
                AuditLogRepository repository, CancellationToken ct) =>
            {
                var paging = new PageRequest(page, pageSize);
                var paged = page is not null || pageSize is not null;
                var take = paged ? paging.PageSize : Math.Clamp(limit ?? DefaultLimit, 1, MaxLimit);
                DateOnly? monthStart = null;
                if (!string.IsNullOrWhiteSpace(month))
                {
                    if (!DateOnly.TryParseExact(month + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
                        return Results.ValidationProblem(new Dictionary<string, string[]> { ["month"] = ["حدد الشهر بصيغة YYYY-MM."] });
                    monthStart = parsed;
                }
                var financeVisible = principal.HasClaim("permission", "finance.read");
                var (rows, total) = await repository.ListAsync(
                    monthStart, take, paged ? paging.Offset : 0L, paging, paged, financeVisible, ct);
                PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
                return Results.Ok(rows);
            })
            .RequireAuthorization("audit.read")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<List<AuditLogEntry>>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("ListAuditLog")
            .WithTags("auditing");
        return app;
    }
}
