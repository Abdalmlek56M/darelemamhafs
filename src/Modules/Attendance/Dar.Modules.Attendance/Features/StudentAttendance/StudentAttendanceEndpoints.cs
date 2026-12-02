using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Persistence;
using Npgsql;

namespace Dar.Modules.Attendance.Features.StudentAttendance;

/// <summary>
/// GET /api/student-attendance, /roster and /session-summary (attendance.access, scoped to the account's circles) and
/// POST /api/student-attendance (attendance.edit) on the same URLs, JSON, statuses and Arabic messages as the legacy API.
/// A restricted account may only read the roster of a slot of its own circles and only mark students of its own circles.
/// </summary>
public static class StudentAttendanceEndpoints
{
    public static IEndpointRouteBuilder MapStudentAttendance(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/student-attendance/roster", RosterAsync)
            .RequireAuthorization("attendance.access")
            .Produces<List<RosterStudent>>(StatusCodes.Status200OK)
            .WithName("GetStudentAttendanceRoster").WithTags("attendance");

        app.MapGet("/api/student-attendance/session-summary", SummaryAsync)
            .RequireAuthorization("attendance.access")
            .Produces<List<SessionSummaryRow>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("GetStudentSessionSummary").WithTags("attendance");

        app.MapGet("/api/student-attendance", ListAsync)
            .RequireAuthorization("attendance.access")
            .Produces<List<StudentAttendanceRow>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("ListStudentAttendance").WithTags("attendance");

        app.MapPost("/api/student-attendance", MarkAsync)
            .RequireAuthorization("attendance.edit")
            .AddEndpointFilter(new BodyScopeFilter<StudentAttendanceMarkRequest>("enrollment", r => r.EnrollmentId))
            .Produces<SavedStudentAttendance>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("MarkStudentAttendance").WithTags("attendance");
        return app;
    }

    private static async Task<IResult> ListAsync(
        string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal, StudentAttendanceReadRepository repository, CancellationToken ct)
    {
        if (!BillingMonth.TryParse(month, out var from)) return BillingMonth.Invalid();
        return await PagedReplies.ListAsync(http, page, pageSize, (paging, paged) => repository.ListAsync(from, principal, paging, paged, ct));
    }

    private static async Task<IResult> SummaryAsync(
        string? month, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal, StudentSessionSummaryRepository repository, CancellationToken ct)
    {
        if (!BillingMonth.TryParse(month, out var from)) return BillingMonth.Invalid();
        return await PagedReplies.ListAsync(http, page, pageSize, (paging, paged) => repository.ListAsync(from, principal, paging, paged, ct));
    }

    private static async Task<IResult> RosterAsync(
        Guid scheduleSlotId, DateOnly date, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
        NpgsqlDataSource db, StudentRosterRepository repository, CancellationToken ct)
    {
        var denied = await EntityScopeGuard.RequireAsync(db, principal, "schedule-slot", scheduleSlotId, ct);
        if (denied is not null) return denied;
        return await PagedReplies.ListAsync(http, page, pageSize, (paging, paged) => repository.ListAsync(scheduleSlotId, date, paging, paged, ct));
    }

    private static Task<IResult> MarkAsync(StudentAttendanceMarkRequest request, ClaimsPrincipal principal, StudentAttendanceMarkHandler handler, CancellationToken ct) =>
        handler.MarkAsync(request, principal, ct);
}
