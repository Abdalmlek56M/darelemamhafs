using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;

namespace Dar.Modules.Academic.Features.Circles;

/// <summary>
/// POST/PUT /api/circles and the with-schedule variants on the same URLs and with the same JSON, statuses
/// and Arabic messages as the legacy API. A restricted account may only touch circles of its own scope; a
/// new circle is judged by the teacher it names (none named = outside any restricted scope).
/// </summary>
public static class CircleWriteEndpoints
{
    public static IEndpointRouteBuilder MapCircleWrites(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/circles", CreateAsync)
            .RequireAuthorization("circles.create")
            .AddEndpointFilter(new BodyScopeFilter<CircleWriteRequest>("teacher", r => r.TeacherId))
            .Produces<AdminCircle>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("CreateAdminCircle").WithTags("academic");

        app.MapPut("/api/circles/{id:guid}", UpdateAsync)
            .RequireAuthorization("circles.edit")
            .AddEndpointFilter(new EntityScopeFilter("circle"))
            .AddEndpointFilter(new BodyScopeFilter<CircleWriteRequest>("teacher", r => r.TeacherId))
            .Produces<AdminCircle>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("UpdateAdminCircle").WithTags("academic");

        app.MapPost("/api/circles/with-schedule", CreateWithScheduleAsync)
            .RequireAuthorization("circles.create")
            .AddEndpointFilter(new BodyScopeFilter<CircleWithScheduleRequest>("teacher", r => r.TeacherId))
            .Produces<CircleWithScheduleResult>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("CreateAdminCircleWithSchedule").WithTags("academic");

        app.MapPut("/api/circles/{id:guid}/with-schedule", UpdateWithScheduleAsync)
            .RequireAuthorization("circles.edit")
            .AddEndpointFilter(new EntityScopeFilter("circle"))
            .AddEndpointFilter(new BodyScopeFilter<CircleWithScheduleRequest>("teacher", r => r.TeacherId))
            .Produces<CircleWithScheduleResult>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("UpdateAdminCircleWithSchedule").WithTags("academic");
        return app;
    }

    private static Task<IResult> CreateAsync(CircleWriteRequest request, ClaimsPrincipal principal, CircleSaveHandler handler, CancellationToken ct) =>
        handler.CreateAsync(request, principal, ct);

    private static Task<IResult> UpdateAsync(Guid id, CircleWriteRequest request, ClaimsPrincipal principal, CircleSaveHandler handler, CancellationToken ct) =>
        handler.UpdateAsync(id, request, principal, ct);

    private static Task<IResult> CreateWithScheduleAsync(CircleWithScheduleRequest request, ClaimsPrincipal principal, CircleWithScheduleHandler handler, CancellationToken ct) =>
        handler.CreateAsync(request, principal, ct);

    private static Task<IResult> UpdateWithScheduleAsync(Guid id, CircleWithScheduleRequest request, ClaimsPrincipal principal, CircleWithScheduleHandler handler, CancellationToken ct) =>
        handler.UpdateAsync(id, request, principal, ct);
}
