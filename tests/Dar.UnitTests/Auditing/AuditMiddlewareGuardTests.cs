using Microsoft.Extensions.DependencyInjection;
using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;

namespace Dar.UnitTests.Auditing;

/// <summary>The parts of the audit middleware that never reach the database: the direct-DELETE refusal and what it leaves alone.</summary>
public sealed class AuditMiddlewareGuardTests
{
    private static readonly NpgsqlDataSource NeverOpened = NpgsqlDataSource.Create("Host=127.0.0.1;Database=never_opened");

    private static async Task<(int Status, string Body, bool Reached)> SendAsync(string method, string path, AuditScope? scope = null)
    {
        var reached = false;
        var middleware = new AuditMiddleware(_ => { reached = true; return Task.CompletedTask; },
            NullLogger<AuditMiddleware>.Instance, scope ?? AuditScope.AllApi);
        var services = new ServiceCollection().AddSingleton(NeverOpened).BuildServiceProvider();
        var context = new DefaultHttpContext { RequestServices = services, User = new ClaimsPrincipal(new ClaimsIdentity()) };
        context.Request.Method = method;
        context.Request.Path = path;
        context.Response.Body = new MemoryStream();
        await middleware.InvokeAsync(context);
        context.Response.Body.Position = 0;
        return (context.Response.StatusCode, await new StreamReader(context.Response.Body).ReadToEndAsync(), reached);
    }

    [Theory]
    [InlineData("/api/students/11111111-1111-4111-8111-111111111111")]
    [InlineData("/api/circles/11111111-1111-4111-8111-111111111111")]
    [InlineData("/api/admin/backups/11111111-1111-4111-8111-111111111111")]
    public async Task A_direct_delete_of_a_record_is_refused_with_the_legacy_message(string path)
    {
        var (status, body, reached) = await SendAsync("DELETE", path);
        Assert.Equal(StatusCodes.Status409Conflict, status);
        Assert.Equal(AuditMiddleware.DirectDeleteMessage, JsonDocument.Parse(body).RootElement.GetProperty("message").GetString());
        Assert.False(reached);
    }

    [Theory]
    [InlineData("/api/admin/trash/11111111-1111-4111-8111-111111111111")]
    [InlineData("/api/admin/users/11111111-1111-4111-8111-111111111111")]
    public async Task Trash_and_account_deletes_are_not_refused(string path)
    {
        var (_, _, reached) = await SendAsync("DELETE", path);
        Assert.True(reached);
    }

    [Theory]
    [InlineData("GET", "/api/students")]
    [InlineData("POST", "/api/auth/login")]
    [InlineData("POST", "/api/setup/admin")]
    [InlineData("POST", "/api/admin/backups")]
    [InlineData("POST", "/api/admin/trash")]
    [InlineData("POST", "/api/admin/audit-log/5/restore-before")]
    [InlineData("POST", "/health")]
    public async Task Reads_and_excluded_routes_pass_straight_through(string method, string path)
    {
        var (status, _, reached) = await SendAsync(method, path);
        Assert.True(reached);
        Assert.Equal(StatusCodes.Status200OK, status);
    }

    [Fact]
    public async Task A_path_outside_the_scope_is_never_refused_or_audited()
    {
        var onlyLegacy = new AuditScope(path => path.StartsWithSegments("/api") && !path.StartsWithSegments("/api/v1"));
        var (status, _, reached) = await SendAsync("DELETE", "/api/v1/meet/rooms/11111111-1111-4111-8111-111111111111", onlyLegacy);
        Assert.True(reached);
        Assert.Equal(StatusCodes.Status200OK, status);
    }
}
