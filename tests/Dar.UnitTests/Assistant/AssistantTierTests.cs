using System.Security.Claims;
using Dar.Common.Assistant;

namespace Dar.UnitTests.Assistant;

public class AssistantTierTests
{
    private static ClaimsPrincipal Signed(params string[] permissions) =>
        new(new ClaimsIdentity(permissions.Select(p => new Claim("permission", p)), "test"));

    [Fact]
    public void Anonymous_is_public_even_with_permission_claims_but_no_authentication_type()
    {
        Assert.Equal("public", AssistantTier.Of(new ClaimsPrincipal(new ClaimsIdentity())));
        Assert.Equal("public", AssistantTier.Of(new ClaimsPrincipal(new ClaimsIdentity([new Claim("permission", "settings.manage")]))));
    }

    [Theory]
    [InlineData("admin", new[] { "settings.manage", "supervisor.portal" })]
    [InlineData("supervisor", new[] { "supervisor.portal", "teacher.portal" })]
    [InlineData("teacher", new[] { "teacher.portal" })]
    [InlineData("member", new[] { "account.password.self" })]
    [InlineData("member", new string[0])]
    public void Highest_portal_wins(string expected, string[] permissions) => Assert.Equal(expected, AssistantTier.Of(Signed(permissions)));
}
