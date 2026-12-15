using Dar.Common.Domain;

namespace Dar.UnitTests.Permissions;

/// <summary>The one catalog served to the users screen (GET /api/admin/permissions) and used for policies.</summary>
public sealed class PermissionCatalogTests
{
    [Fact]
    public void Codes_are_unique_and_every_code_has_an_arabic_name()
    {
        var codes = PermissionCodes.All.Select(p => p.Code).ToArray();

        Assert.Equal(codes.Length, codes.Distinct(StringComparer.Ordinal).Count());
        Assert.All(PermissionCodes.All, p =>
        {
            Assert.Matches("^[a-z][a-z0-9.]+$", p.Code);
            Assert.False(string.IsNullOrWhiteSpace(p.NameAr));
        });
    }

    [Fact]
    public void Catalog_keeps_the_sixty_five_codes_the_users_screen_has_always_offered()
    {
        Assert.Equal(69, PermissionCodes.All.Length);
        Assert.Contains(PermissionCodes.All, p => p is { Code: "users.manage", NameAr: "إدارة الحسابات والصلاحيات" });
        Assert.Contains(PermissionCodes.All, p => p is { Code: "students.read", NameAr: "عرض الطلاب وسجلاتهم" });
        Assert.Contains(PermissionCodes.All, p => p.Code == "meet.bot.control");
        Assert.Contains(PermissionCodes.All, p => p.Code == "circles.invites.manage");
        Assert.Contains(PermissionCodes.All, p => p.Code == "circles.requests.approve");
    }

    [Theory]
    [InlineData("finance.read", true)]
    [InlineData("nope", false)]
    [InlineData(null, false)]
    public void IsKnown_matches_the_catalog(string? code, bool expected)
    {
        Assert.Equal(expected, PermissionCodes.IsKnown(code));
    }
}
