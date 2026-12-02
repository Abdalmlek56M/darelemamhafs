using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Modules.Secretariat.Domain;
using Dar.Modules.Secretariat.Persistence;

namespace Dar.Modules.Secretariat.Features.ListStudents;

public sealed record ListStudentsQuery(string? Search, string? Status, int Page, int PageSize);

/// <summary>The versioned list. It reads through the same repository as GET /api/students and only reshapes the rows.</summary>
public sealed class ListStudentsHandler(StudentReadRepository repository)
{
    public async Task<PagedResult<StudentResponse>> HandleAsync(
        ListStudentsQuery query, ClaimsPrincipal principal, CancellationToken cancellationToken)
    {
        var paging = new PageRequest(query.Page, Math.Clamp(query.PageSize, 1, PageRequest.MaxPageSize));
        var (rows, total) = await repository.ListAsync(
            principal, new StudentFilter(query.Search, query.Status), paging, paged: true, financeVisible: false, cancellationToken);
        return new PagedResult<StudentResponse>(rows.Select(StudentResponse.From).ToArray(), paging.Page, paging.PageSize, total);
    }
}

public static class ListStudentsEndpoint
{
    public static RouteGroupBuilder MapListStudents(this RouteGroupBuilder group)
    {
        group.MapGet("", async (
                string? search,
                string? status,
                int? page,
                int? pageSize,
                ClaimsPrincipal principal,
                ListStudentsHandler handler,
                CancellationToken cancellationToken) =>
            {
                var result = await handler.HandleAsync(
                    new ListStudentsQuery(search, status, page ?? 1, pageSize ?? PageRequest.DefaultPageSize),
                    principal, cancellationToken);
                return Results.Ok(result);
            })
            .RequireAuthorization("students.read")
            .Produces<PagedResult<StudentResponse>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("ListStudents")
            .WithTags("secretariat");

        return group;
    }
}
