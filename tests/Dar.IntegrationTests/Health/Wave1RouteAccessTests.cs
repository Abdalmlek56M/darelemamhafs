using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Dar.IntegrationTests.Health;

/// <summary>
/// Wave 1 of the legacy retirement: the ported read routes refuse anonymous calls exactly like the
/// legacy host (401, empty body, no-store), and the modular /api/v1 surface keeps its problem details.
/// No database is needed: authorization runs before any query.
/// </summary>
public sealed class Wave1RouteAccessTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    public static TheoryData<string> PortedRoutes() =>
    [
        "/api/health/details",
        "/api/admin/permissions",
        "/api/collections?month=2026-01",
        "/api/finance-entry-options?month=2026-01",
        "/api/collection-reports",
        "/api/collection-reports/95000000-0000-4000-8000-000000000001",
        "/api/summary/collections?month=2026-01",
        "/api/summary/finance-entry-options?month=2026-01",
        "/api/summary/profit?month=2026-01",
        "/api/summary/teacher-attendance?month=2026-01",
    ];

    [Theory]
    [MemberData(nameof(PortedRoutes))]
    public async Task Anonymous_call_is_401_with_an_empty_body_and_no_store(string path)
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync(path);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(string.Empty, await response.Content.ReadAsStringAsync());
        // The client parses the header and may reorder the directives, so check each one.
        var cacheControl = string.Join(", ", response.Headers.GetValues("Cache-Control"));
        Assert.All(new[] { "no-store", "no-cache", "must-revalidate" }, directive => Assert.Contains(directive, cacheControl));
    }

    [Fact]
    public async Task Modular_api_keeps_problem_details_for_a_bare_401()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/api/v1/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }
}
