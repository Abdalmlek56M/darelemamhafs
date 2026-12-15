using System.Security.Claims;
using Dar.Modules.Academic.Features.CircleHub;
using Xunit;

namespace Dar.UnitTests.Academic;

public sealed class CircleHubRulesTests
{
    [Theory]
    [InlineData("https://dar-elemam-hafs.rigxhardware.com/doc.pdf", true)]
    [InlineData("http://example.com/resource", true)]
    [InlineData("", true)]
    [InlineData(null, true)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("data:text/html,<script>alert(1)</script>", false)]
    [InlineData("ftp://example.com/file", false)]
    public void IsSafeHttpUrl_AllowsOnlyHttpAndHttps(string? url, bool expected)
    {
        Assert.Equal(expected, CircleAccessGuard.IsSafeHttpUrl(url));
    }

    [Fact]
    public void SanitizeFileName_StripsTraversalAndSpecialChars()
    {
        var cleaned = CircleAccessGuard.SanitizeFileName("../../evil<script>.pdf");
        Assert.DoesNotContain("..", cleaned);
        Assert.DoesNotContain("/", cleaned);
        Assert.DoesNotContain("<", cleaned);
        Assert.EndsWith(".pdf", cleaned);
    }

    [Fact]
    public void GenerateInviteCode_ProducesSafeLowercaseAlphanumericCode()
    {
        var a = CircleInviteHandler.GenerateInviteCode();
        var b = CircleInviteHandler.GenerateInviteCode();

        Assert.Equal(10, a.Length);
        Assert.Matches("^[a-z0-9]{10}$", a);
        Assert.NotEqual(a, b);
    }

    [Fact]
    public void ResolveRoleLabel_MatchesHighestAuthorizedRole()
    {
        var teacher = new ClaimsPrincipal(new ClaimsIdentity([new Claim("permission", "teacher.portal")]));
        var supervisor = new ClaimsPrincipal(new ClaimsIdentity([new Claim("permission", "supervisor.portal")]));
        var admin = new ClaimsPrincipal(new ClaimsIdentity([new Claim("permission", "users.manage")]));
        var student = new ClaimsPrincipal(new ClaimsIdentity([new Claim("permission", "student.portal")]));

        Assert.Equal("teacher", CircleAccessGuard.ResolveRoleLabel(teacher));
        Assert.Equal("supervisor", CircleAccessGuard.ResolveRoleLabel(supervisor));
        Assert.Equal("admin", CircleAccessGuard.ResolveRoleLabel(admin));
        Assert.Equal("student", CircleAccessGuard.ResolveRoleLabel(student));
    }
}
