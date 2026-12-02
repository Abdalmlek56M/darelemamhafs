using Dar.Api.Infrastructure.Http;
using Microsoft.AspNetCore.Http;

namespace Dar.IntegrationTests.Health;

public sealed class LegacyContractTests
{
    [Theory]
    [InlineData("/api/collections", true)]
    [InlineData("/api/summary/profit", true)]
    [InlineData("/api/admin/permissions", true)]
    [InlineData("/api/health/details", true)]
    [InlineData("/api/v1/auth/me", false)]
    [InlineData("/api/v1", false)]
    [InlineData("/api/openapi/v1.json", false)]
    [InlineData("/health", false)]
    [InlineData("/assets/app.js", false)]
    public void Applies_only_to_legacy_api_paths(string path, bool expected)
    {
        Assert.Equal(expected, LegacyContract.AppliesTo(new PathString(path)));
    }

    [Fact]
    public void Cache_headers_forbid_storing_the_answer()
    {
        var context = new DefaultHttpContext();

        LegacyContract.ApplyCacheHeaders(context.Response);

        Assert.Equal("no-store, no-cache, must-revalidate", context.Response.Headers.CacheControl.ToString());
        Assert.Equal("no-cache", context.Response.Headers.Pragma.ToString());
    }
}
