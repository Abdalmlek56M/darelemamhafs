using Dar.Common.Security;
using Microsoft.Extensions.Configuration;

namespace Dar.Modules.Identity.Features.PasswordSignIn;

/// <summary>Public configuration for the login &amp; registration page (public keys only; secrets never leave the server).</summary>
public static class TurnstileConfigEndpoint
{
    public static RouteGroupBuilder MapTurnstileConfig(this RouteGroupBuilder group)
    {
        group.MapGet("/config", (TurnstileVerifier verifier, IConfiguration configuration) =>
            {
                var googleClientId = configuration["Auth:Google:ClientId"];
                return Results.Ok(new
                {
                    enabled = verifier.Enabled,
                    siteKey = verifier.Enabled ? verifier.SiteKey : null,
                    googleClientId = string.IsNullOrWhiteSpace(googleClientId) ? null : googleClientId.Trim(),
                    registrationEnabled = true
                });
            })
            .AllowAnonymous()
            .WithName("AuthConfig")
            .WithTags("identity");
        return group;
    }
}
