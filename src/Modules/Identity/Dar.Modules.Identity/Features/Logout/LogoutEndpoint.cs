using System.Security.Claims;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Features.LegacyAuth;
using Dar.Modules.Identity.Infrastructure;
using Microsoft.AspNetCore.Authentication;

namespace Dar.Modules.Identity.Features.Logout;

public static class LogoutEndpoint
{
    public static RouteGroupBuilder MapLogout(this RouteGroupBuilder group)
    {
        group.MapPost("/logout", async (HttpContext httpContext, ClaimsPrincipal user, IIdentityRepository repository, CancellationToken ct) =>
            {
                if (Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                    await repository.RevokeSessionsAsync(userId, ct);
                await httpContext.SignOutAsync(AuthSession.Scheme);
                await LegacySessionCookie.SignOutAsync(httpContext);
                return Results.Ok(new { success = true });
            })
            .RequireAuthorization()
            .Produces(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .WithName("Logout")
            .WithTags("identity");

        return group;
    }
}
