using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Modules.Secretariat.Domain;
using Dar.Modules.Secretariat.Persistence;

namespace Dar.Modules.Secretariat.Features.GetStudent;

public sealed class GetStudentHandler(StudentReadRepository repository)
{
    // A student outside the caller's circles reads as missing, as it always did on this URL.
    public async Task<StudentResponse> HandleAsync(Guid id, ClaimsPrincipal principal, CancellationToken cancellationToken)
    {
        var student = await repository.FindVisibleAsync(principal, id, financeVisible: false, cancellationToken)
                      ?? throw AppException.NotFound("الطالبة غير موجودة.");
        return StudentResponse.From(student);
    }
}

public static class GetStudentEndpoint
{
    public static RouteGroupBuilder MapGetStudent(this RouteGroupBuilder group)
    {
        group.MapGet("/{id:guid}", async (
                Guid id,
                ClaimsPrincipal principal,
                GetStudentHandler handler,
                CancellationToken cancellationToken) =>
            {
                var student = await handler.HandleAsync(id, principal, cancellationToken);
                return Results.Ok(student);
            })
            .RequireAuthorization("students.read")
            .Produces<StudentResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .WithName("GetStudent")
            .WithTags("secretariat");

        return group;
    }
}
