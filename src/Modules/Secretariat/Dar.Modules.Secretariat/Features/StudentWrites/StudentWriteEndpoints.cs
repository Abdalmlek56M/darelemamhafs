using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Modules.Secretariat.Contracts;

namespace Dar.Modules.Secretariat.Features.StudentWrites;

/// <summary>
/// POST /api/students, PUT /api/students/{id}, PATCH /api/students/{id}/status and POST /api/students/{id}/notes on
/// the same URLs, JSON, statuses and Arabic messages as the legacy API. A restricted account may only touch students
/// of its own scope and may not create one (a new student belongs to no circle yet). Trash and restore stay on
/// /api/admin/trash.
/// </summary>
public static class StudentWriteEndpoints
{
    public static IEndpointRouteBuilder MapStudentWrites(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/students", CreateAsync)
            .RequireAuthorization("students.create")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<AdminStudent>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("CreateAdminStudent").WithTags("secretariat");

        app.MapPut("/api/students/{id:guid}", UpdateAsync)
            .RequireAuthorization("students.edit")
            .AddEndpointFilter(new EntityScopeFilter("student"))
            .Produces<AdminStudent>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("UpdateAdminStudent").WithTags("secretariat");

        app.MapPatch("/api/students/{id:guid}/status", ChangeStatusAsync)
            .RequireAuthorization("students.edit")
            .AddEndpointFilter(new EntityScopeFilter("student"))
            .Produces<AdminStudent>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("ChangeAdminStudentStatus").WithTags("secretariat");

        app.MapPost("/api/students/{id:guid}/notes", AddNoteAsync)
            .RequireAuthorization("students.edit")
            .AddEndpointFilter(new EntityScopeFilter("student"))
            .Produces<PersonNote>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("AddAdminStudentNote").WithTags("secretariat");
        return app;
    }

    private static Task<IResult> CreateAsync(StudentWriteRequest request, ClaimsPrincipal principal, StudentSaveHandler handler, CancellationToken ct) =>
        handler.CreateAsync(request, principal, ct);

    private static Task<IResult> UpdateAsync(Guid id, StudentWriteRequest request, ClaimsPrincipal principal, StudentSaveHandler handler, CancellationToken ct) =>
        handler.UpdateAsync(id, request, principal, ct);

    private static Task<IResult> ChangeStatusAsync(Guid id, StudentStatusRequest request, ClaimsPrincipal principal, StudentStatusHandler handler, CancellationToken ct) =>
        handler.ChangeAsync(id, request, principal, ct);

    private static Task<IResult> AddNoteAsync(Guid id, StudentNoteRequest request, ClaimsPrincipal principal, StudentSaveHandler handler, CancellationToken ct) =>
        handler.AddNoteAsync(id, request, principal, ct);
}
