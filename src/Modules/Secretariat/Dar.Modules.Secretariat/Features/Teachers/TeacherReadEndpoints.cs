using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Secretariat.Contracts;
using Dar.Modules.Secretariat.Persistence;

namespace Dar.Modules.Secretariat.Features.Teachers;

/// <summary>
/// GET /api/teachers and /api/teachers/{id}/history (teachers.read) on the same URLs and with the same
/// JSON as the legacy API. A restricted account only sees its own teachers; the hourly rate and every
/// money field need finance.read.
/// </summary>
public static class TeacherReadEndpoints
{
    private const int UnpagedAttendanceLimit = 100;

    public static IEndpointRouteBuilder MapTeacherReads(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/teachers", ListAsync)
            .RequireAuthorization("teachers.read")
            .Produces<List<AdminTeacher>>(StatusCodes.Status200OK)
            .WithName("ListAdminTeachers")
            .WithTags("secretariat");

        app.MapGet("/api/teachers/{id:guid}/history", HistoryAsync)
            .RequireAuthorization("teachers.read")
            .AddEndpointFilter(new EntityScopeFilter("teacher"))
            .Produces<TeacherHistory>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("GetTeacherHistory")
            .WithTags("secretariat");
        return app;
    }

    private static async Task<IResult> ListAsync(
        string? search, string? status, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
        TeacherReadRepository repository, CancellationToken ct)
    {
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var (rows, total) = await repository.ListAsync(principal, search, status, paging, paged, CanReadFinance(principal), ct);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(rows);
    }

    private static async Task<IResult> HistoryAsync(
        Guid id, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
        TeacherReadRepository teachers, TeacherHistoryRepository history, CancellationToken ct)
    {
        var financeVisible = CanReadFinance(principal);
        var teacher = await teachers.FindAsync(id, financeVisible, ct);
        if (teacher is null) return Results.NotFound();
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var take = paged ? paging.PageSize : UnpagedAttendanceLimit;
        var circlesVisible = principal.HasClaim("permission", "circles.read");
        var attendanceVisible = principal.HasClaim("permission", "attendance.read") || principal.HasClaim("permission", "attendance.edit");

        var notes = await history.NotesAsync(id, ct);
        var circles = circlesVisible ? await history.CirclesAsync(id, financeVisible, ct) : [];
        var slots = circlesVisible ? await history.SlotsAsync(id, ct) : [];
        var (attendance, attendanceTotal) = attendanceVisible
            ? await history.AttendanceAsync(id, take, paging, paged, financeVisible, ct)
            : ([], 0L);
        var totals = attendanceVisible ? await history.TotalsAsync(id, financeVisible, ct) : null;

        PaginationHeaderWriter.Write(http.Response, attendanceTotal, paging, attendance.Count, paged);
        return Results.Ok(new TeacherHistory(
            teacher, circles, slots, attendance, notes, attendanceVisible, circlesVisible, financeVisible,
            take, attendanceTotal, totals));
    }

    private static bool CanReadFinance(ClaimsPrincipal principal) => principal.HasClaim("permission", "finance.read");
}
