using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;

namespace Dar.Modules.Academic.Features.ScheduleSlots;

/// <summary>
/// POST /api/schedule-slots and PUT /api/schedule-slots/{id} (schedule.edit) on the same URLs and with the same
/// JSON, statuses and Arabic messages as the legacy API. A restricted account may only touch slots of its own circles.
/// </summary>
public static class ScheduleSlotWriteEndpoints
{
    public static IEndpointRouteBuilder MapScheduleSlotWrites(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/schedule-slots", CreateAsync)
            .RequireAuthorization("schedule.edit")
            .AddEndpointFilter(new BodyScopeFilter<ScheduleSlotWriteRequest>("circle", r => r.CircleId))
            .Produces<SavedScheduleSlot>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("CreateScheduleSlot").WithTags("academic");

        app.MapPut("/api/schedule-slots/{id:guid}", UpdateAsync)
            .RequireAuthorization("schedule.edit")
            .AddEndpointFilter(new EntityScopeFilter("schedule-slot"))
            .Produces<UpdatedScheduleSlot>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("UpdateScheduleSlot").WithTags("academic");
        return app;
    }

    private static Task<IResult> CreateAsync(ScheduleSlotWriteRequest request, ClaimsPrincipal principal, ScheduleSlotSaveHandler handler, CancellationToken ct) =>
        handler.CreateAsync(request, principal, ct);

    private static Task<IResult> UpdateAsync(Guid id, ScheduleSlotUpdateRequest request, ClaimsPrincipal principal, ScheduleSlotSaveHandler handler, CancellationToken ct) =>
        handler.UpdateAsync(id, request, principal, ct);
}
