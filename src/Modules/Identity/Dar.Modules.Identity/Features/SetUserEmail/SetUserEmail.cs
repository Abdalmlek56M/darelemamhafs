using System.Net.Mail;
using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Identity.Abstractions;

namespace Dar.Modules.Identity.Features.SetUserEmail;

public sealed record SetUserEmailRequest(string Email);

public sealed class SetUserEmailHandler(IIdentityRepository repository)
{
    public async Task HandleAsync(
        Guid userId,
        SetUserEmailRequest request,
        Guid actorId,
        IReadOnlyCollection<string> actorPermissions,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Email) ||
            !MailAddress.TryCreate(request.Email.Trim(), out var address))
        {
            throw AppException.Validation("email", "اكتب بريدًا إلكترونيًا صحيحًا.");
        }

        // SEC-03 / N-SEC-01: the e-mail decides who can sign in, so the same authority rule applies.
        if (actorId != userId &&
            !AccountAuthority.CanManage(actorPermissions, await repository.GetPermissionCodesAsync(userId, cancellationToken)))
            throw AppException.Forbidden(AccountAuthority.DeniedMessage);

        var email = address.Address.Trim().ToLowerInvariant();
        if (await repository.EmailExistsAsync(email, userId, cancellationToken))
            throw AppException.Conflict("هذا البريد مستخدم لحساب آخر.");

        var updated = await repository.UpdateEmailAsync(userId, email, actorId, cancellationToken);
        if (!updated) throw AppException.NotFound("الحساب غير موجود.");
    }
}

public static class SetUserEmailEndpoint
{
    public static IEndpointRouteBuilder MapSetUserEmail(this IEndpointRouteBuilder app)
    {
        app.MapPut("/api/v1/users/{id:guid}/email", async (
                Guid id,
                SetUserEmailRequest request,
                SetUserEmailHandler handler,
                ClaimsPrincipal principal,
                CancellationToken cancellationToken) =>
            {
                var actorId = Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsed)
                    ? parsed
                    : Guid.Empty;
                if (actorId == Guid.Empty) throw AppException.Unauthorized();

                var actorPermissions = principal.FindAll("permission").Select(claim => claim.Value).ToArray();
                await handler.HandleAsync(id, request, actorId, actorPermissions, cancellationToken);
                return Results.Ok(new { id, email = request.Email.Trim().ToLowerInvariant() });
            })
            .RequireAuthorization("users.manage")
            .AddEndpointFilter<Dar.Common.Permissions.UnscopedOnlyEndpointFilter>()
            .Produces(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .WithName("SetUserEmail")
            .WithTags("identity");

        return app;
    }
}
