using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Domain;

namespace Dar.Modules.Identity.Infrastructure;

/// <summary>
/// The admin cookie (<c>DarEltahfeez.Admin</c>) so the modular API serves the admin screens on the same origin
/// without a second login. See ADR-0006: shared Data Protection key ring + explicit ticket purpose.
/// Since Wave 7 this host also OWNS the cookie: it issues, slides and ends it with the options dar-legacy used
/// (Strict, HttpOnly, Secure as the request, 8 hours sliding, 30 days for remember-me), so the same cookie is
/// valid on both hosts and a rollback to dar-legacy keeps everybody signed in.
/// </summary>
public static class AdminSessionBridge
{
    public const string Scheme = "dar_admin_bridge";
    public const string PolicyScheme = "Dar.Session";
    public const string CookieName = "DarEltahfeez.Admin";
    public const string ApplicationName = "DarEltahfeez";
    public const string KeysPathConfigurationKey = "DataProtection:KeysPath";

    /// <summary>Scheme name used by dar-legacy; part of the cookie ticket purpose.</summary>
    private const string LegacyTicketSchemeName = "Cookies";

    /// <summary>Cookie name of the teacher/supervisor session (see IdentityModule).</summary>
    public const string SessionCookieName = "dar_session";
    /// <summary>Sent by the teacher portal on every request so it never falls back to the admin cookie.</summary>
    public const string TeacherPortalHeader = "X-Dar-Portal";
    public const string TeacherPortalHeaderValue = "teacher";

    public static IServiceCollection AddAdminSessionBridge(
        this IServiceCollection services,
        IConfiguration configuration,
        bool isDevelopment)
    {
        services.AddAuthentication()
            .AddCookie(Scheme, options =>
            {
                options.Cookie = new CookieBuilder
                {
                    Name = CookieName,
                    HttpOnly = true,
                    SameSite = SameSiteMode.Strict,
                    // As dar-legacy: nginx terminates TLS and forwards X-Forwarded-Proto, so production stays Secure
                    // while plain-HTTP staging does not issue a cookie the browser would drop.
                    SecurePolicy = CookieSecurePolicy.SameAsRequest,
                    Path = "/"
                };
                options.ExpireTimeSpan = TimeSpan.FromHours(8);
                options.SlidingExpiration = true;
                options.Events.OnValidatePrincipal = ValidatePrincipalAsync;
                options.Events.OnRedirectToLogin = context =>
                {
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    return Task.CompletedTask;
                };
                options.Events.OnRedirectToAccessDenied = context =>
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    return Task.CompletedTask;
                };
            })
            // Tries the admin cookie first, then the teacher/supervisor session. Choosing a
            // scheme by cookie presence alone let a stale dar_session (issued by a previous
            // key ring) mask a valid admin cookie and turned every /api/v1 call into 401.
            .AddScheme<AuthenticationSchemeOptions, DarSessionHandler>(PolicyScheme, "Dar session selector", _ => { });

        // The legacy ticket is protected with the "Cookies" purpose; the bridge must use the
        // exact same purpose string even though its own scheme has a different name.
        services.AddOptions<CookieAuthenticationOptions>(Scheme)
            .Configure<IDataProtectionProvider>((options, provider) =>
            {
                var protector = provider.CreateProtector(
                    "Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationMiddleware",
                    LegacyTicketSchemeName,
                    "v2");
                options.TicketDataFormat = new SlimAdminTicketDataFormat(new TicketDataFormat(protector));
            });

        services.Configure<AuthenticationOptions>(options =>
        {
            options.DefaultScheme = PolicyScheme;
            options.DefaultAuthenticateScheme = PolicyScheme;
            options.DefaultChallengeScheme = PolicyScheme;
            options.DefaultSignInScheme = AuthSession.Scheme;
        });

        // Same key ring and application name as dar-legacy (ADR-0006). Without a configured
        // path the framework default is used, which is fine for local development.
        var keysPath = configuration[KeysPathConfigurationKey];
        var dataProtection = services.AddDataProtection().SetApplicationName(ApplicationName);
        if (!string.IsNullOrWhiteSpace(keysPath))
            dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keysPath));

        return services;
    }

    /// <summary>A revoked, missing or unreadable ticket also clears the cookie, as dar-legacy always did.</summary>
    private static async Task RejectAsync(CookieValidatePrincipalContext context)
    {
        context.RejectPrincipal();
        await context.HttpContext.SignOutAsync(Scheme);
    }

    private static async Task ValidatePrincipalAsync(CookieValidatePrincipalContext context)
    {
        var logger = context.HttpContext.RequestServices
            .GetRequiredService<ILoggerFactory>()
            .CreateLogger("Dar.Modules.Identity.AdminSessionBridge");

        var principal = context.Principal;
        if (!Guid.TryParse(principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            logger.LogInformation("Admin cookie rejected: no usable user id claim.");
            await RejectAsync(context);
            return;
        }

        AuthUser? user;
        try
        {
            var repository = context.HttpContext.RequestServices.GetRequiredService<IIdentityRepository>();
            user = await repository.FindByIdAsync(userId, context.HttpContext.RequestAborted);
        }
        catch (Exception exception)
        {
            // A database outage must not silently authenticate a stale cookie.
            logger.LogWarning(exception, "Admin cookie rejected: the user lookup failed.");
            context.RejectPrincipal();
            return;
        }

        if (user is null)
        {
            logger.LogInformation("Admin cookie rejected: user {UserId} is missing, inactive or locked.", userId);
            await RejectAsync(context);
            return;
        }

        var versionClaim = principal?.FindFirstValue("session_version");
        if (!int.TryParse(versionClaim, out var version) || version != user.SessionVersion)
        {
            logger.LogInformation(
                "Admin cookie rejected: session version changed for {UserId} (cookie {CookieVersion}, current {CurrentVersion}).",
                userId,
                versionClaim,
                user.SessionVersion);
            await RejectAsync(context);
            return;
        }

        var current = principal!.FindAll("permission")
            .Select(claim => claim.Value)
            .OrderBy(value => value, StringComparer.Ordinal)
            .ToArray();
        var fresh = user.Permissions.OrderBy(value => value, StringComparer.Ordinal).ToArray();
        var currentTeacherId = principal.FindFirstValue("teacher_id");
        var freshTeacherId = user.TeacherId?.ToString();
        if (current.SequenceEqual(fresh, StringComparer.Ordinal)
            && string.Equals(currentTeacherId, freshTeacherId, StringComparison.Ordinal)) return;

        // Permissions or teacher link moved: use the fresh set for this request without rewriting the legacy cookie.
        logger.LogInformation("Legacy admin cookie refreshed in memory for {UserId}: claims changed.", userId);
        var claims = principal.Claims.Where(claim => claim.Type is not "permission" and not "teacher_id").ToList();
        claims.AddRange(fresh.Select(permission => new Claim("permission", permission)));
        if (!string.IsNullOrWhiteSpace(freshTeacherId))
            claims.Add(new Claim("teacher_id", freshTeacherId));
        context.ReplacePrincipal(new ClaimsPrincipal(new ClaimsIdentity(claims, Scheme)));
    }
}

/// <summary>
/// Authenticates whichever Dar session is valid: the legacy admin cookie first, then the
/// teacher/supervisor session. A single request may legitimately carry both cookies, and a
/// stale session cookie must never mask a valid admin cookie (that caused production 401s).
/// </summary>
internal sealed class DarSessionHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory loggerFactory,
    UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, loggerFactory, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        // The teacher portal explicitly marks its requests. It must use only its own session,
        // never the admin bridge cookie, even when both exist in the same browser.
        if (string.Equals(
                Request.Headers[AdminSessionBridge.TeacherPortalHeader].ToString(),
                AdminSessionBridge.TeacherPortalHeaderValue,
                StringComparison.OrdinalIgnoreCase))
        {
            var teacherSession = await Context.AuthenticateAsync(AuthSession.Scheme);
            return teacherSession.Succeeded ? teacherSession : AuthenticateResult.NoResult();
        }

        if (Request.Cookies.ContainsKey(AdminSessionBridge.CookieName))
        {
            var admin = await Context.AuthenticateAsync(AdminSessionBridge.Scheme);
            if (admin.Succeeded) return admin;
        }

        if (Request.Cookies.ContainsKey(AdminSessionBridge.SessionCookieName))
        {
            var session = await Context.AuthenticateAsync(AuthSession.Scheme);
            if (session.Succeeded) return session;
        }

        return AuthenticateResult.NoResult();
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties) =>
        Context.ChallengeAsync(AuthSession.Scheme, properties);

    protected override Task HandleForbiddenAsync(AuthenticationProperties properties) =>
        Context.ForbidAsync(AuthSession.Scheme, properties);
}
