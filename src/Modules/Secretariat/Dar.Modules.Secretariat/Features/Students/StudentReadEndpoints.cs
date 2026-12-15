using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Secretariat.Contracts;
using Dar.Modules.Secretariat.Persistence;
using Npgsql;

namespace Dar.Modules.Secretariat.Features.Students;

/// <summary>
/// GET /api/students, /api/students/{id} and /api/students/{id}/history (students.read) on the same
/// URLs and with the same JSON as the legacy API. A restricted account only reaches students enrolled
/// in its own circles. Money fields need finance.read.
/// </summary>
public static class StudentReadEndpoints
{
    public static IEndpointRouteBuilder MapStudentReads(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/students", ListAsync)
            .RequireAuthorization("students.read")
            .Produces<List<AdminStudent>>(StatusCodes.Status200OK)
            .WithName("ListAdminStudents")
            .WithTags("secretariat");

        app.MapGet("/api/students/{id:guid}", GetAsync)
            .RequireAuthorization("students.read")
            .Produces<AdminStudent>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("GetAdminStudent")
            .WithTags("secretariat");

        app.MapGet("/api/students/{id:guid}/history", HistoryAsync)
            .RequireAuthorization("students.read")
            .Produces<StudentHistory>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("GetStudentHistory")
            .WithTags("secretariat");
        return app;
    }

    private static async Task<IResult> ListAsync(
        string? search, string? status, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
        StudentReadRepository repository, CancellationToken ct)
    {
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var (rows, total) = await repository.ListAsync(
            principal, new StudentFilter(search, status), paging, paged, CanReadFinance(principal), ct);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(rows);
    }

    private static async Task<IResult> GetAsync(
        Guid id, ClaimsPrincipal principal, NpgsqlDataSource db, StudentReadRepository repository, CancellationToken ct)
    {
        var denied = await StudentScopeGuard.RequireAsync(db, principal, id, ct);
        if (denied is not null) return denied;
        var student = await repository.FindAsync(id, CanReadFinance(principal), ct);
        return student is null ? Results.NotFound() : Results.Ok(student);
    }

    private static async Task<IResult> HistoryAsync(
        Guid id, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal, NpgsqlDataSource db,
        StudentReadRepository students, StudentHistoryRepository history, CancellationToken ct)
    {
        var denied = await StudentScopeGuard.RequireAsync(db, principal, id, ct);
        if (denied is not null) return denied;
        var financeVisible = CanReadFinance(principal);
        var scope = await ScopeSql.LoadAsync(db, principal, ct);
        var student = await students.FindAsync(id, financeVisible, ct);
        if (student is null) return Results.NotFound();

        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var attendanceVisible = principal.HasClaim("permission", "attendance.read") || principal.HasClaim("permission", "attendance.edit");
        var enrollments = await history.EnrollmentsAsync(id, scope, financeVisible, ct);
        var charges = financeVisible ? await history.ChargesAsync(id, scope, ct) : [];
        var (notes, notesTotal) = await history.NotesAsync(id, paging, paged, ct);
        var (attendance, attendanceTotal) = attendanceVisible
            ? await history.AttendanceAsync(id, scope, paging, paged, ct)
            : ([], 0L);
        PaginationHeaderWriter.Write(http.Response, attendanceTotal, paging, attendance.Count, paged);
        return Results.Ok(new StudentHistory(
            student, enrollments, charges, notes, attendance, attendanceVisible, attendanceTotal, notesTotal,
            principal.HasClaim("permission", "finance.read")));
    }

    private static bool CanReadFinance(ClaimsPrincipal principal) => principal.HasClaim("permission", "finance.read");
}
