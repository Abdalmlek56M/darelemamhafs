using System.Text.Json;
using Dar.Modules.Identity.Features.LegacyAuth;

namespace Dar.UnitTests.Identity;

/// <summary>The sign-in screen reads these answers by name, as the legacy API wrote them (anonymous objects there, records here).</summary>
public sealed class LegacyAuthJsonShapeTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly Guid A = Guid.Parse("11111111-1111-4111-8111-111111111111");

    [Fact]
    public void The_session_keeps_the_legacy_property_order()
    {
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","username":"u","displayName":"n","permissionCodes":["a","b"]}""",
            JsonSerializer.Serialize(new LegacySession(A, "u", "n", ["a", "b"]), Web));
    }

    [Fact]
    public void Setup_status_config_logout_and_password_change_keep_the_legacy_names()
    {
        Assert.Equal("""{"needsInitialAdmin":false,"schoolName":"s"}""", JsonSerializer.Serialize(new SetupStatus(false, "s"), Web));
        Assert.Equal("""{"enabled":false,"siteKey":null}""", JsonSerializer.Serialize(new LegacyAuthConfig(false, null), Web));
        Assert.Equal("""{"success":true}""", JsonSerializer.Serialize(new LoggedOut(true), Web));
        Assert.Equal("""{"changed":true,"reauthenticate":true,"message":"m"}""", JsonSerializer.Serialize(new PasswordChanged(true, true, "m"), Web));
    }

    [Fact]
    public void The_request_bodies_read_the_names_the_spa_sends()
    {
        var login = JsonSerializer.Deserialize<LegacyLoginRequest>("""{"username":"u","password":"p","rememberMe":true,"turnstileToken":"t"}""", Web)!;
        Assert.Equal(("u", "p", true, "t"), (login.Username, login.Password, login.RememberMe, login.TurnstileToken));
        var change = JsonSerializer.Deserialize<LegacyChangePasswordRequest>("""{"currentPassword":"a","newPassword":"b"}""", Web)!;
        Assert.Equal(("a", "b"), (change.CurrentPassword, change.NewPassword));
        var setup = JsonSerializer.Deserialize<InitialAdminRequest>("""{"username":"u","displayName":"d","password":"p"}""", Web)!;
        Assert.Equal(("u", "d", "p"), (setup.Username, setup.DisplayName, setup.Password));
    }

    [Fact]
    public void Cookie_sessions_last_thirty_days_when_remembered()
    {
        Assert.Equal(30, LegacySessionCookie.RememberDays);
    }
}
