using Dar.Modules.Identity.Features.Profile;
using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Security;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Infrastructure;

namespace Dar.Modules.Identity.Features.LegacyAuth;

/// <summary>
/// The sign-in surface the admin SPA has always called (/api/auth/* and /api/setup/*), with the legacy statuses, JSON and
/// Arabic messages. Session routes accept only the admin cookie (the teacher session never reaches them, as before).
/// </summary>
public static class LegacyAuthEndpoints
{
    /// <summary>Policy that authenticates with the admin cookie only (registered in <see cref="IdentityModule"/>).</summary>
    public const string AdminCookiePolicy = "admin.cookie";

    public static IEndpointRouteBuilder MapLegacyAuth(this IEndpointRouteBuilder app)
    {
        MapAnonymous(app);
        var session = app.MapGroup("/api/auth").WithTags("identity").RequireAuthorization(AdminCookiePolicy);

        session.MapGet("/me", (ClaimsPrincipal user) => Results.Ok(LegacySessionCookie.ToSession(user)))
            .Produces<LegacySession>(StatusCodes.Status200OK).Produces(StatusCodes.Status401Unauthorized).WithName("LegacyMe");
        session.MapGet("/my-profile", (ClaimsPrincipal user, UserProfileHandler handler, CancellationToken ct) =>
                handler.GetAsync(user, ct))
            .WithName("GetManagementProfile");
        session.MapPut("/my-profile", (UpdateUserProfileRequest request, ClaimsPrincipal user, UserProfileHandler handler, HttpContext http, CancellationToken ct) =>
                handler.UpdateAsync(request, user, http, ct))
            .ProducesProblem(409).WithName("UpdateManagementProfile");
        session.MapPost("/logout", LogoutAsync)
            .Produces<LoggedOut>(StatusCodes.Status200OK).Produces(StatusCodes.Status401Unauthorized).WithName("LegacyLogout");
        session.MapPost("/change-password", (LegacyChangePasswordRequest request, ClaimsPrincipal user, LegacyPasswordChangeHandler handler, CancellationToken ct) =>
                handler.HandleAsync(request, user, ct))
            .RequireAuthorization("account.password.self").RequireRateLimiting("auth")
            .Produces<PasswordChanged>(StatusCodes.Status200OK).ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status400BadRequest).Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden).Produces<ApiMessage>(StatusCodes.Status429TooManyRequests)
            .WithName("LegacyChangePassword");
        return app;
    }

    private static void MapAnonymous(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/auth/config", (TurnstileVerifier turnstile) =>
                Results.Ok(new LegacyAuthConfig(turnstile.Enabled, turnstile.Enabled ? turnstile.SiteKey : null)))
            .AllowAnonymous().Produces<LegacyAuthConfig>(StatusCodes.Status200OK).WithName("LegacyAuthConfig").WithTags("identity");
        app.MapPost("/api/auth/login", (LegacyLoginRequest request, HttpContext http, LegacyLoginHandler handler, CancellationToken ct) =>
                handler.HandleAsync(request, http, ct))
            .AllowAnonymous().RequireRateLimiting("auth")
            .Produces<LegacySession>(StatusCodes.Status200OK).ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized).Produces<ApiMessage>(StatusCodes.Status400BadRequest)
            .Produces<ApiMessage>(StatusCodes.Status429TooManyRequests).Produces<ApiMessage>(StatusCodes.Status503ServiceUnavailable)
            .WithName("LegacyLogin").WithTags("identity");
        app.MapGet("/api/setup/status", (LegacySetupHandler handler, CancellationToken ct) => handler.StatusAsync(ct))
            .AllowAnonymous().Produces<SetupStatus>(StatusCodes.Status200OK).WithName("LegacySetupStatus").WithTags("identity");
        app.MapPost("/api/setup/admin", (InitialAdminRequest request, HttpContext http, LegacySetupHandler handler, CancellationToken ct) =>
                handler.CreateAsync(request, http, ct))
            .AllowAnonymous().RequireRateLimiting("auth")
            .Produces<LegacySession>(StatusCodes.Status200OK).ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status403Forbidden).Produces<ApiMessage>(StatusCodes.Status409Conflict)
            .WithName("LegacySetupAdmin").WithTags("identity");
    }

    private static async Task<IResult> LogoutAsync(HttpContext http, ClaimsPrincipal user, IIdentityRepository repository, CancellationToken ct)
    {
        // The cookie is stateless, so ending it must also end every cookie of the account: the session version is checked per request.
        await repository.RevokeSessionsAsync(LegacySessionCookie.ActorId(user), ct);
        await LegacySessionCookie.SignOutAsync(http);
        return Results.Ok(new LoggedOut(true));
    }
}
