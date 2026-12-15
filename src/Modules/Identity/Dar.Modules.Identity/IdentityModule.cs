using Dar.Common.Security;
using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Features.AdminUsers;
using Dar.Modules.Identity.Features.Settings;
using Dar.Modules.Identity.Features.ChangePassword;
using Dar.Modules.Identity.Features.GetCurrentUser;
using Dar.Modules.Identity.Features.GoogleSignIn;
using Dar.Modules.Identity.Features.LegacyAuth;
using Dar.Modules.Identity.Features.ListPermissions;
using Dar.Modules.Identity.Features.Logout;
using Dar.Modules.Identity.Features.PasswordSignIn;
using Dar.Modules.Identity.Features.Profile;
using Dar.Modules.Identity.Features.Register;
using Dar.Modules.Identity.Features.RequestEmailOtp;
using Dar.Modules.Identity.Features.SetUserEmail;
using Dar.Modules.Identity.Features.VerifyEmailOtp;
using Dar.Modules.Identity.Infrastructure;
using Dar.Modules.Identity.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Dar.Modules.Identity;

public static class IdentityModule
{
    public static IServiceCollection AddIdentityModule(
        this IServiceCollection services,
        IConfiguration configuration,
        bool isDevelopment)
    {
        if (!isDevelopment && string.IsNullOrWhiteSpace(configuration["Auth:Otp:Pepper"]))
            throw new InvalidOperationException("Auth:Otp:Pepper must be configured outside Development. OTP login cannot run with a process-local key.");

        var turnstileSection = configuration.GetSection("Auth:Turnstile");
        if (turnstileSection.GetValue<bool>("Enabled")
            && (string.IsNullOrWhiteSpace(turnstileSection["SiteKey"])
                || string.IsNullOrWhiteSpace(turnstileSection["SecretKey"])
                || string.IsNullOrWhiteSpace(turnstileSection["ExpectedHostname"])))
            throw new InvalidOperationException("Auth:Turnstile is enabled but SiteKey/SecretKey/ExpectedHostname is missing. Set them in the server environment.");
        services.AddHttpContextAccessor();
        services.AddScoped<IIdentityRepository, IdentityRepository>();
        services.AddSingleton<ITicketStore, DatabaseTicketStore>();
        services.AddSingleton<OtpCodeHasher>();
        services.Configure<SmtpOptions>(configuration.GetSection("Auth:Smtp"));

        services.AddSingleton<IEmailSender>(sp =>
        {
            var config = sp.GetRequiredService<IConfiguration>();
            return string.IsNullOrWhiteSpace(config["Auth:Smtp:Host"])
                ? ActivatorUtilities.CreateInstance<LoggingEmailSender>(sp)
                : ActivatorUtilities.CreateInstance<SmtpEmailSender>(sp);
        });

        services.AddSingleton<EmailQueue>();
        services.AddHostedService(sp => sp.GetRequiredService<EmailQueue>());

        services.AddHttpClient();
        services.AddMemoryCache();
        services.AddSingleton<TurnstileVerifier>();
        services.AddScoped<RequestEmailOtpHandler>();
        services.AddScoped<VerifyEmailOtpHandler>();
        services.AddScoped<PasswordSignInHandler>();
        services.AddScoped<RegisterHandler>();
        services.AddScoped<UserProfileHandler>();
        services.AddScoped<ChangePasswordHandler>();
        services.AddScoped<GoogleSignInHandler>();
        services.AddScoped<SetUserEmailHandler>();
        services.AddScoped<AdminUserReader>();
        services.AddScoped<AdminUserGuards>();
        services.AddScoped<AdminUserHandler>();
        services.AddScoped<LogoReader>();
        services.AddScoped<SettingsReader>();
        services.AddScoped<SettingsWriter>();
        services.AddScoped<SettingsHandler>();
        services.AddScoped<AvatarHandler>();
        services.AddScoped<LegacyLoginHandler>();
        services.AddScoped<LegacyLoginAudit>();
        services.AddScoped<LegacySetupHandler>();
        services.AddScoped<LegacyPasswordChangeHandler>();

        services.AddAuthentication(AuthSession.Scheme)
            .AddCookie(options =>
            {
                options.Cookie.Name = "dar_session";
                options.Cookie.HttpOnly = true;
                options.Cookie.SameSite = SameSiteMode.Lax;
                options.Cookie.SecurePolicy = isDevelopment
                    ? CookieSecurePolicy.SameAsRequest
                    : CookieSecurePolicy.Always;
                options.ExpireTimeSpan = TimeSpan.FromHours(8);
                options.SlidingExpiration = true;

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
                options.Events.OnValidatePrincipal = async context =>
                {
                    var principal = context.Principal;
                    var idValue = principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (!Guid.TryParse(idValue, out var userId))
                    {
                        context.RejectPrincipal();
                        await context.HttpContext.SignOutAsync(AuthSession.Scheme);
                        return;
                    }

                    var repository = context.HttpContext.RequestServices.GetRequiredService<IIdentityRepository>();
                    var user = await repository.FindByIdAsync(userId, context.HttpContext.RequestAborted);
                    var versionValue = principal?.FindFirstValue("session_version");
                    if (user is null || !int.TryParse(versionValue, out var version) || version != user.SessionVersion)
                    {
                        // Deactivated user, password/email change, or other revocation.
                        context.RejectPrincipal();
                        await context.HttpContext.SignOutAsync(AuthSession.Scheme);
                        return;
                    }

                    var oldPermissions = principal!.FindAll("permission")
                        .Select(claim => claim.Value)
                        .OrderBy(value => value, StringComparer.Ordinal)
                        .ToArray();
                    var newPermissions = user.Permissions
                        .OrderBy(value => value, StringComparer.Ordinal)
                        .ToArray();
                    var oldTeacherId = principal.FindFirstValue("teacher_id");
                    var newTeacherId = user.TeacherId?.ToString();
                    var oldProfile = principal.FindFirstValue("profile_completed");
                    var newProfile = user.ProfileCompleted ? "true" : "false";
                    var oldDisplayName = principal.FindFirstValue("display_name");
                    if (!oldPermissions.SequenceEqual(newPermissions, StringComparer.Ordinal) ||
                        !string.Equals(oldTeacherId, newTeacherId, StringComparison.Ordinal) ||
                        !string.Equals(oldProfile, newProfile, StringComparison.Ordinal) ||
                        !string.Equals(oldDisplayName, user.DisplayName, StringComparison.Ordinal))
                    {
                        var claims = principal.Claims.Where(claim => claim.Type is not "permission" and not "teacher_id" and not "profile_completed" and not "display_name").ToList();
                        claims.Add(new Claim("display_name", user.DisplayName));
                        claims.Add(new Claim("profile_completed", newProfile));
                        claims.AddRange(newPermissions.Select(permission => new Claim("permission", permission)));
                        if (!string.IsNullOrWhiteSpace(newTeacherId))
                            claims.Add(new Claim("teacher_id", newTeacherId));
                        context.ReplacePrincipal(new ClaimsPrincipal(new ClaimsIdentity(claims, AuthSession.Scheme)));
                        context.ShouldRenew = true;
                    }
                };
            });

        // ITicketStore is a singleton; attach it to the cookie options without
        // building a temporary service provider. Skip it when no database is
        // configured so build/liveness tests do not need PostgreSQL.
        if (!string.IsNullOrWhiteSpace(configuration.GetConnectionString("Default")))
        {
            services.AddOptions<CookieAuthenticationOptions>(AuthSession.Scheme)
                .Configure<ITicketStore>((options, store) => options.SessionStore = store);
        }

        // The admin SPA keeps using the legacy cookie (ADR-0006). The bridge is read-only.
        services.AddAdminSessionBridge(configuration, isDevelopment);

        services.AddAuthorization(options =>
        {
            foreach (var permission in PermissionCodes.All)
            {
                options.AddPolicy(permission.Code, policy =>
                    policy.RequireAuthenticatedUser().RequireClaim("permission", permission.Code));
            }

            // The sign-in routes of the admin SPA read the admin cookie only; the teacher session never reaches them (as in dar-legacy).
            options.AddPolicy(LegacyAuthEndpoints.AdminCookiePolicy, policy =>
                policy.AddAuthenticationSchemes(AdminSessionBridge.Scheme).RequireAuthenticatedUser());

            options.AddPolicy("schedule.access", policy =>
                policy.RequireAuthenticatedUser().RequireAssertion(context =>
                    context.User.HasClaim("permission", "schedule.read") ||
                    context.User.HasClaim("permission", "schedule.edit") ||
                    context.User.HasClaim("permission", "attendance.read") ||
                    context.User.HasClaim("permission", "attendance.edit")));

            options.AddPolicy("attendance.access", policy =>
                policy.RequireAuthenticatedUser().RequireAssertion(context =>
                    context.User.HasClaim("permission", "attendance.read") ||
                    context.User.HasClaim("permission", "attendance.edit")));

            options.AddPolicy("attendance.correct", policy =>
                policy.RequireAuthenticatedUser().RequireAssertion(context =>
                    context.User.HasClaim("permission", "attendance.edit") ||
                    context.User.HasClaim("permission", "supervisor.attendance.correct")));

            options.AddPolicy("unpaid.access", policy =>
                policy.RequireAuthenticatedUser().RequireAssertion(context =>
                    context.User.HasClaim("permission", "supervisor.unpaid") ||
                    context.User.HasClaim("permission", "finance.read") ||
                    context.User.HasClaim("permission", "users.manage")));

            options.AddPolicy("requests.review", policy =>
                policy.RequireAuthenticatedUser().RequireAssertion(context =>
                    context.User.HasClaim("permission", "supervisor.attendance.requests") ||
                    context.User.HasClaim("permission", "users.manage")));

            options.AddPolicy("communication.access", policy =>
                policy.RequireAuthenticatedUser().RequireAssertion(context =>
                    context.User.HasClaim("permission", "supervisor.communication") ||
                    context.User.HasClaim("permission", "users.manage")));
        });

        return services;
    }

    public static IEndpointRouteBuilder MapIdentityEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/auth").WithTags("identity");

        group.MapTurnstileConfig();
        group.MapRequestEmailOtp();
        group.MapVerifyEmailOtp();
        group.MapPasswordSignIn();
        group.MapRegister();
        group.MapChangePassword();
        group.MapGoogleSignIn();
        group.MapGetCurrentUser();
        group.MapUserProfile();
        group.MapLogout();

        app.MapLegacyAuth();
        app.MapSetUserEmail();
        app.MapListPermissions();
        app.MapAdminUsers();
        app.MapSettings();

        return app;
    }
}
