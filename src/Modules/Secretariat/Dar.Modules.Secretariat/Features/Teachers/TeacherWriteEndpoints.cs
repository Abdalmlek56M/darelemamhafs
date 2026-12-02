using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Modules.Secretariat.Contracts;

namespace Dar.Modules.Secretariat.Features.Teachers;

/// <summary>
/// POST /api/teachers, PUT /api/teachers/{id} and POST /api/teachers/{id}/notes on the same URLs, JSON, statuses and
/// Arabic messages as the legacy API. A restricted account may only touch teachers of its own scope and may not
/// create one. Trash and restore stay on /api/admin/trash.
/// </summary>
public static class TeacherWriteEndpoints
{
    public static IEndpointRouteBuilder MapTeacherWrites(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/teachers", CreateAsync)
            .RequireAuthorization("teachers.create")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<AdminTeacher>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("CreateAdminTeacher").WithTags("secretariat");

        app.MapPut("/api/teachers/{id:guid}", UpdateAsync)
            .RequireAuthorization("teachers.edit")
            .AddEndpointFilter(new EntityScopeFilter("teacher"))
            .Produces<AdminTeacher>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("UpdateAdminTeacher").WithTags("secretariat");

        app.MapPost("/api/teachers/{id:guid}/notes", AddNoteAsync)
            .RequireAuthorization("teachers.edit")
            .AddEndpointFilter(new EntityScopeFilter("teacher"))
            .Produces<PersonNote>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status404NotFound)
            .WithName("AddAdminTeacherNote").WithTags("secretariat");
        return app;
    }

    private static Task<IResult> CreateAsync(TeacherWriteRequest request, ClaimsPrincipal principal, TeacherSaveHandler handler, CancellationToken ct) =>
        handler.CreateAsync(request, principal, ct);

    private static Task<IResult> UpdateAsync(Guid id, TeacherWriteRequest request, ClaimsPrincipal principal, TeacherSaveHandler handler, CancellationToken ct) =>
        handler.UpdateAsync(id, request, principal, ct);

    private static Task<IResult> AddNoteAsync(Guid id, StudentNoteRequest request, ClaimsPrincipal principal, TeacherSaveHandler handler, CancellationToken ct) =>
        handler.AddNoteAsync(id, request, principal, ct);
}
