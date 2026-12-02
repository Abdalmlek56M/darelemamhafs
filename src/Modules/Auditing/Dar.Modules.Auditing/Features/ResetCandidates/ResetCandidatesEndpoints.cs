using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Auditing.Contracts;
using Dar.Modules.Auditing.Persistence;
using Npgsql;

namespace Dar.Modules.Auditing.Features.ResetCandidates;

public static class ResetCandidatesEndpoints
{
    private const string UnknownKind = "نوع قوائم إعادة الضبط غير معروف.";

    /// <summary>
    /// GET /api/admin/reset-candidates and /{entity} (trash.manage). The lists expose names and money
    /// labels, so the domain read permissions are required on top, and a restricted account only
    /// receives records of its own circles.
    /// </summary>
    public static IEndpointRouteBuilder MapResetCandidates(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/reset-candidates", ListAllAsync)
            .RequireAuthorization("trash.manage")
            .Produces<ResetCandidateLists>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("ListResetCandidates")
            .WithTags("auditing");

        app.MapGet("/api/admin/reset-candidates/{entity}", PageAsync)
            .RequireAuthorization("trash.manage")
            .Produces<List<ResetCandidate>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .WithName("PageResetCandidates")
            .WithTags("auditing");
        return app;
    }

    private static async Task<IResult> ListAllAsync(
        ClaimsPrincipal principal, NpgsqlDataSource db, ResetCandidatesRepository repository, CancellationToken ct)
    {
        var forbidden = ForbiddenWithoutReadPermissions(principal);
        if (forbidden is not null) return forbidden;
        var scope = await ScopeSql.LoadAsync(db, principal, ct);
        Task<List<ResetCandidate>> Read(ResetCandidateSource source) => repository.ListAllAsync(source, scope, ct);
        return Results.Ok(new ResetCandidateLists(
            await Read(ResetCandidateCatalog.TeacherAttendance), await Read(ResetCandidateCatalog.StudentAttendance),
            await Read(ResetCandidateCatalog.ScheduleSlots), await Read(ResetCandidateCatalog.MonthlyCharges),
            await Read(ResetCandidateCatalog.Payments), await Read(ResetCandidateCatalog.AdvertisingExpenses),
            await Read(ResetCandidateCatalog.OperatingExpenses), await Read(ResetCandidateCatalog.GeneralOperatingExpenses),
            await Read(ResetCandidateCatalog.CollectionReports)));
    }

    private static async Task<IResult> PageAsync(
        string entity, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
        NpgsqlDataSource db, ResetCandidatesRepository repository, CancellationToken ct)
    {
        var source = ResetCandidateCatalog.Find(entity);
        if (source is null) return Results.NotFound(new { message = UnknownKind });
        if (!principal.HasClaim("permission", source.ReadPermission))
            return Results.Json(new { message = "عرض قائمة التصفير يتطلب صلاحية القراءة المناسبة." }, statusCode: StatusCodes.Status403Forbidden);
        var scope = await ScopeSql.LoadAsync(db, principal, ct);
        var paged = page is not null || pageSize is not null;
        var paging = new PageRequest(page, pageSize);
        // School-wide (unlinked) candidates are outside every circle/teacher scope: fail closed.
        if (!scope.All && !source.CircleLinked)
        {
            PaginationHeaderWriter.Write(http.Response, 0, paging, 0, paged);
            return Results.Ok(Array.Empty<ResetCandidate>());
        }
        var (rows, total) = await repository.PageAsync(source, scope, paging, paged, ct);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(rows);
    }

    private static IResult? ForbiddenWithoutReadPermissions(ClaimsPrincipal principal)
    {
        if (!principal.HasClaim("permission", "students.read"))
            return Results.Json(new { message = "عرض قوائم التصفير يتطلب صلاحية عرض بيانات الطلاب." }, statusCode: StatusCodes.Status403Forbidden);
        if (!principal.HasClaim("permission", "finance.read"))
            return Results.Json(new { message = "عرض قوائم التصفير يتطلب صلاحية عرض البيانات المالية." }, statusCode: StatusCodes.Status403Forbidden);
        return null;
    }
}
