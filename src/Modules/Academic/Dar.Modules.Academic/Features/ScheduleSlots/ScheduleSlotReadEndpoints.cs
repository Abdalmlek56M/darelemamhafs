using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Persistence;

namespace Dar.Modules.Academic.Features.ScheduleSlots;

public static class ScheduleSlotReadEndpoints
{
    /// <summary>GET /api/schedule-slots[?page&amp;pageSize] (schedule.access, scoped to the account's circles).</summary>
    public static IEndpointRouteBuilder MapScheduleSlotReads(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/schedule-slots", async Task<IResult> (
                int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
                ScheduleSlotReadRepository repository, CancellationToken ct) =>
            {
                var paging = new PageRequest(page, pageSize);
                var paged = page is not null || pageSize is not null;
                var (rows, total) = await repository.ListAsync(principal, paging, paged, ct);
                PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
                return Results.Ok(rows);
            })
            .RequireAuthorization("schedule.access")
            .Produces<List<ScheduleSlotRow>>(StatusCodes.Status200OK)
            .WithName("ListScheduleSlots")
            .WithTags("academic");
        return app;
    }
}
