using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Modules.Academic.Contracts;

namespace Dar.Modules.Academic.Features.Enrollments;

/// <summary>
/// POST /api/enrollments, POST /api/circle-enrollments/bulk and PATCH /api/enrollments/{id}/pause|resume|end on the
/// same URLs, JSON, statuses and Arabic messages as the legacy API. A restricted account may only enroll into circles
/// of its own scope and only change enrollments of its own circles.
/// </summary>
public static class EnrollmentWriteEndpoints
{
    public static IEndpointRouteBuilder MapEnrollmentWrites(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/enrollments", CreateAsync)
            .RequireAuthorization("students.edit")
            .AddEndpointFilter(new BodyScopeFilter<EnrollmentWriteRequest>("circle", r => r.CircleId))
            .Produces<CreatedEnrollment>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("CreateEnrollment").WithTags("academic");

        app.MapPost("/api/circle-enrollments/bulk", BulkAsync)
            .RequireAuthorization("students.edit")
            .AddEndpointFilter(new BodyScopeFilter<BulkEnrollmentWriteRequest>("circle", r => r.CircleId))
            .Produces<BulkEnrollmentResult>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("BulkEnroll").WithTags("academic");

        app.MapPatch("/api/enrollments/{id:guid}/pause", PauseAsync)
            .RequireAuthorization("students.edit")
            .AddEndpointFilter(new EntityScopeFilter("enrollment"))
            .Produces<EnrollmentStatusChange>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("PauseEnrollment").WithTags("academic");

        app.MapPatch("/api/enrollments/{id:guid}/resume", ResumeAsync)
            .RequireAuthorization("students.edit")
            .AddEndpointFilter(new EntityScopeFilter("enrollment"))
            .Produces<EnrollmentStatusChange>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("ResumeEnrollment").WithTags("academic");

        app.MapPatch("/api/enrollments/{id:guid}/end", EndAsync)
            .RequireAuthorization("students.edit")
            .AddEndpointFilter(new EntityScopeFilter("enrollment"))
            .Produces<EndedEnrollment>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("EndEnrollment").WithTags("academic");
        return app;
    }

    private static Task<IResult> CreateAsync(EnrollmentWriteRequest request, ClaimsPrincipal principal, EnrollmentCreateHandler handler, CancellationToken ct) =>
        handler.CreateAsync(request, principal, ct);

    private static Task<IResult> BulkAsync(BulkEnrollmentWriteRequest request, ClaimsPrincipal principal, EnrollmentBulkHandler handler, CancellationToken ct) =>
        handler.BulkAsync(request, principal, ct);

    private static Task<IResult> PauseAsync(Guid id, EnrollmentStatusChangeRequest request, ClaimsPrincipal principal, EnrollmentPauseResumeHandler handler, CancellationToken ct) =>
        handler.PauseAsync(id, request, principal, ct);

    private static Task<IResult> ResumeAsync(Guid id, EnrollmentStatusChangeRequest request, ClaimsPrincipal principal, EnrollmentPauseResumeHandler handler, CancellationToken ct) =>
        handler.ResumeAsync(id, request, principal, ct);

    private static Task<IResult> EndAsync(Guid id, EnrollmentEndRequest request, ClaimsPrincipal principal, EnrollmentEndHandler handler, CancellationToken ct) =>
        handler.EndAsync(id, request, principal, ct);
}
