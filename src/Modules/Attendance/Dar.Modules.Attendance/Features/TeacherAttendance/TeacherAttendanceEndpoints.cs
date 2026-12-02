using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Persistence;

namespace Dar.Modules.Attendance.Features.TeacherAttendance;

/// <summary>
/// GET /api/teacher-attendance?month=YYYY-MM (attendance.access, scoped to the account's circles), POST /api/teacher-attendance and
/// PUT /api/teacher-attendance/{id}/duration (attendance.edit) on the same URLs, JSON, statuses and Arabic messages as the legacy API.
/// The rate and the pay are hidden from accounts without finance.read.
/// </summary>
public static class TeacherAttendanceEndpoints
{
    public static IEndpointRouteBuilder MapTeacherAttendance(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/teacher-attendance", ListAsync)
            .RequireAuthorization("attendance.access")
            .Produces<List<TeacherAttendanceRow>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("ListTeacherAttendance").WithTags("attendance");

        app.MapPost("/api/teacher-attendance", MarkAsync)
            .RequireAuthorization("attendance.edit")
            .AddEndpointFilter<TeacherMarkScopeFilter>()
            .Produces<SavedTeacherAttendance>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("MarkTeacherAttendance").WithTags("attendance");

        app.MapPut("/api/teacher-attendance/{id:guid}/duration", DurationAsync)
            .RequireAuthorization("attendance.edit")
            .AddEndpointFilter(new EntityScopeFilter("teacher-attendance"))
            .Produces<UpdatedTeacherDuration>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("UpdateTeacherAttendanceDuration").WithTags("attendance");
        return app;
    }

    private static async Task<IResult> ListAsync(
        string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal, TeacherAttendanceReadRepository repository, CancellationToken ct)
    {
        if (!BillingMonth.TryParse(month, out var from)) return BillingMonth.Invalid();
        return await PagedReplies.ListAsync(http, page, pageSize, (paging, paged) => repository.ListAsync(from, principal, paging, paged, ct));
    }

    private static Task<IResult> MarkAsync(TeacherAttendanceMarkRequest request, ClaimsPrincipal principal, TeacherAttendanceMarkHandler handler, CancellationToken ct) =>
        handler.MarkAsync(request, principal, ct);

    private static Task<IResult> DurationAsync(Guid id, TeacherAttendanceDurationRequest request, ClaimsPrincipal principal, TeacherDurationHandler handler, CancellationToken ct) =>
        handler.UpdateAsync(id, request, principal, ct);
}
