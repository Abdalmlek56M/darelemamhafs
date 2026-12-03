using System.Security.Claims;
using Dar.Modules.Identity.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Dar.UnitTests.Identity;

/// <summary>
/// Wave 7 session compatibility: the admin cookie written by dar-legacy is read by this host and the cookie this host
/// writes is read by dar-legacy (same name, flags, lifetime, data-protection purpose and application name), so nobody is
/// signed out by the switch or by a rollback. The legacy side is rebuilt here from its documented purpose strings.
/// </summary>
public sealed class AdminCookieCompatTests
{
    private static readonly Guid UserId = Guid.Parse("33333333-3333-4333-8333-333333333333");

    private static ServiceProvider Host() => new ServiceCollection()
        .AddLogging()
        .AddAdminSessionBridge(new ConfigurationBuilder().Build(), isDevelopment: false)
        .BuildServiceProvider();

    private static ISecureDataFormat<AuthenticationTicket> NewHostFormat(IServiceProvider host) =>
        host.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(AdminSessionBridge.Scheme).TicketDataFormat;

    /// <summary>What dar-legacy does: the "Cookies" scheme purpose under the shared application name.</summary>
    private static TicketDataFormat LegacyFormat(IServiceProvider host) => new(host.GetRequiredService<IDataProtectionProvider>()
        .CreateProtector("Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationMiddleware", "Cookies", "v2"));

    private static AuthenticationTicket Ticket(bool withPermissions, DateTimeOffset? expires = null)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, UserId.ToString()), new(ClaimTypes.Name, "zz-user"),
            new("display_name", "ZZ User"), new("session_version", "7"),
        };
        if (withPermissions) claims.Add(new Claim("permission", "students.read"));
        var properties = new AuthenticationProperties { IsPersistent = true, ExpiresUtc = expires ?? DateTimeOffset.UtcNow.AddDays(30) };
        return new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity(claims, "Cookies")), properties, "Cookies");
    }

    [Fact]
    public void A_cookie_written_by_legacy_before_the_slim_ticket_is_read_by_this_host()
    {
        using var host = Host();
        var cookie = LegacyFormat(host).Protect(Ticket(withPermissions: true));
        var read = NewHostFormat(host).Unprotect(cookie);
        Assert.NotNull(read);
        Assert.Equal(UserId.ToString(), read!.Principal.FindFirstValue(ClaimTypes.NameIdentifier));
        Assert.Equal("7", read.Principal.FindFirstValue("session_version"));
    }

    [Fact]
    public void A_cookie_written_by_this_host_is_read_by_legacy_and_carries_no_permissions()
    {
        using var host = Host();
        var cookie = NewHostFormat(host).Protect(Ticket(withPermissions: true));
        var read = LegacyFormat(host).Unprotect(cookie);
        Assert.NotNull(read);
        Assert.Equal("7", read!.Principal.FindFirstValue("session_version"));
        Assert.Equal("ZZ User", read.Principal.FindFirstValue("display_name"));
        Assert.Empty(read.Principal.FindAll("permission"));
        Assert.True(read.Properties.IsPersistent);
    }

    [Fact]
    public void The_cookie_keeps_the_legacy_name_and_flags()
    {
        using var host = Host();
        var options = host.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(AdminSessionBridge.Scheme);
        Assert.Equal("DarEltahfeez.Admin", options.Cookie.Name);
        Assert.True(options.Cookie.HttpOnly);
        Assert.Equal(SameSiteMode.Strict, options.Cookie.SameSite);
        Assert.Equal(CookieSecurePolicy.SameAsRequest, options.Cookie.SecurePolicy);
        Assert.Equal("/", options.Cookie.Path);
        Assert.Equal(TimeSpan.FromHours(8), options.ExpireTimeSpan);
        Assert.True(options.SlidingExpiration);
    }

    [Fact]
    public void A_cookie_under_another_purpose_or_application_name_is_refused()
    {
        using var host = Host();
        var other = new TicketDataFormat(host.GetRequiredService<IDataProtectionProvider>()
            .CreateProtector("Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationMiddleware", "SomethingElse", "v2"));
        Assert.Null(NewHostFormat(host).Unprotect(other.Protect(Ticket(false))));
        using var foreign = new ServiceCollection().AddDataProtection().SetApplicationName("Other").Services.BuildServiceProvider();
        var foreignCookie = new TicketDataFormat(foreign.GetRequiredService<IDataProtectionProvider>()
            .CreateProtector("Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationMiddleware", "Cookies", "v2")).Protect(Ticket(false));
        Assert.Null(NewHostFormat(host).Unprotect(foreignCookie));
    }

    [Fact]
    public void Tampered_truncated_and_garbage_cookies_never_authenticate_and_never_throw()
    {
        using var host = Host();
        var format = NewHostFormat(host);
        var valid = format.Protect(Ticket(false));
        var random = new Random(7);
        for (var i = 0; i < 300; i++)
        {
            var chars = valid.ToCharArray();
            chars[random.Next(chars.Length)] = (char)random.Next('A', 'z');
            var mutated = new string(chars);
            if (mutated != valid) Assert.Null(format.Unprotect(mutated));
        }
        foreach (var bad in new[] { "", "x", valid[..(valid.Length / 2)], valid + "AAAA", "%%%%", new string('A', 5000) })
            Assert.Null(format.Unprotect(bad));
    }

    [Fact]
    public void A_ticket_keeps_its_own_expiry_so_the_cookie_handler_can_refuse_an_old_one()
    {
        using var host = Host();
        var format = NewHostFormat(host);
        var past = DateTimeOffset.UtcNow.AddMinutes(-5);
        var read = format.Unprotect(format.Protect(Ticket(false, past)));
        Assert.NotNull(read);
        Assert.True(read!.Properties.ExpiresUtc < DateTimeOffset.UtcNow);
    }
}
