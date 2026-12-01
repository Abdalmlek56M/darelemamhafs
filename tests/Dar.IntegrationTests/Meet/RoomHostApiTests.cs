using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dar.Modules.Identity.Infrastructure;
using Dar.Modules.Meet.LiveKit;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace Dar.IntegrationTests.Meet;

/// <summary>
/// Who the real host treats as a room's host, and what one account may send in a minute.
/// Requires DAR_TEST_DATABASE pointing at a disposable database.
/// </summary>
public sealed class RoomHostApiTests : IAsyncLifetime
{
    private const string Password = "ZzTestPass123!";
    private readonly LiveKitRoomSeed seed = new();
    private readonly List<IDisposable> hosts = [];

    public Task InitializeAsync() => seed.CreateAsync();

    public async Task DisposeAsync()
    {
        foreach (var host in hosts) host.Dispose();
        await seed.DisposeAsync();
    }

    [Fact]
    public async Task ASupervisorOfAnotherCircle_IsNotAHost_AndCannotEnterAPrivateRoom()
    {
        if (seed.Db is null) return;
        var (client, user) = await SignInAsync("supervisor.portal", "supervisor.live");
        await ScopeAsync(user, Guid.NewGuid());

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Url(""))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(Url("/token"), null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Url("/participants"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(Url("/end"), null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Settings())).StatusCode);
    }

    [Fact]
    public async Task ASupervisorOfTheCircle_HostsIt_UntilTheCircleLeavesTheirScope()
    {
        if (seed.Db is null) return;
        var (client, user) = await SignInAsync("supervisor.portal");
        await ScopeAsync(user, seed.CircleId);

        var entry = await client.PostAsync(Url("/token"), null);
        Assert.Equal("host", (await entry.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("role").GetString());

        await ExecuteAsync($"UPDATE app_user_scopes SET scope_id = '{Guid.NewGuid()}' WHERE user_id = '{user}';");
        // Entering again is decided afresh: the earlier host seat gives nothing.
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(Url("/token"), null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(Url("/end"), null)).StatusCode);
    }

    [Fact]
    public async Task AChildrenCircleCannotBeListedOnTheHomePage()
    {
        if (seed.Db is null) return;
        await ExecuteAsync($"UPDATE circles SET is_children = TRUE WHERE id = '{seed.CircleId}';");
        var (admin, _) = await SignInAsync("meet.manage");

        var listing = await admin.PutAsJsonAsync(Settings(), new { listedOnHome = true });
        var mode = await admin.PutAsJsonAsync(Settings(), new { roomMode = "scheduled" });

        Assert.Equal(HttpStatusCode.BadRequest, listing.StatusCode);
        Assert.Equal(HttpStatusCode.OK, mode.StatusCode);
        var saved = await mode.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(saved.GetProperty("listedOnHome").GetBoolean());
        Assert.False(saved.GetProperty("canChangeListing").GetBoolean());
    }

    [Fact]
    public async Task ChatAndBoardAreLimitedPerAccount_NotOnlyPerAddress()
    {
        if (seed.Db is null) return;
        var (first, _) = await SignInAsync("meet.manage");
        var (second, _) = await SignInAsync(first, "meet.manage");
        foreach (var client in new[] { first, second })
            Assert.Equal(HttpStatusCode.OK, (await client.PostAsync(Url("/token"), null)).StatusCode);

        Task<HttpResponseMessage> Chat(HttpClient client) =>
            client.PostAsJsonAsync(Url("/live/chat"), new { id = Guid.NewGuid().ToString("N"), text = "ZZ-TEST" });

        Assert.Equal(HttpStatusCode.OK, (await Chat(first)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Chat(first)).StatusCode);
        // The same address, another account.
        Assert.Equal(HttpStatusCode.OK, (await Chat(second)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await first.GetAsync(Url("/live/board?since=0"))).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await first.GetAsync(Url("/live/board?since=0"))).StatusCode);
    }

    private string Url(string path) => $"/api/v1/rooms/{seed.InviteCode}{path}";

    private string Settings() => $"/api/v1/rooms/circle/{seed.CircleId}/settings";

    private Task<(HttpClient Client, Guid User)> SignInAsync(params string[] permissions) =>
        SignInAsync(null, permissions);

    /// <summary>A new ZZ-TEST account, signed in on the same host as <paramref name="sibling"/>.</summary>
    private async Task<(HttpClient Client, Guid User)> SignInAsync(HttpClient? sibling, params string[] permissions)
    {
        var user = Guid.NewGuid();
        var username = $"zz_{user.ToString("N")[..16]}";
        await ExecuteAsync($"""
            INSERT INTO app_users(id, username, display_name, password_hash, is_active)
            VALUES ('{user}', '{username}', 'ZZ-TEST', '{PasswordHasher.Hash(Password)}', TRUE);
            INSERT INTO user_permissions(user_id, permission_code)
            SELECT '{user}', code FROM unnest(ARRAY['{string.Join("','", permissions)}']) AS code;
            """);
        var client = (sibling is null ? factory = Factory() : factory!).CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/auth/password",
            new { username, password = Password, rememberMe = false });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (client, user);
    }

    private WebApplicationFactory<Program>? factory;

    private WebApplicationFactory<Program> Factory()
    {
        var created = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Default"] = seed.ConnectionString,
                ["Auth:Otp:Pepper"] = "integration-test-pepper-1234567890",
                // Nothing listens here: the tests never need a real LiveKit server.
                [LiveKitOptions.EnvUrl] = "http://127.0.0.1:9",
                [LiveKitOptions.EnvApiKey] = "devkey",
                [LiveKitOptions.EnvApiSecret] = "devsecret-at-least-32-characters-long",
                ["Meet:LiveRateLimit:ChatPerUserPerMinute"] = "1",
                ["Meet:LiveRateLimit:BoardReadsPerUserPerMinute"] = "1",
            }));
        });
        hosts.Add(created);
        return created;
    }

    private Task ScopeAsync(Guid user, Guid circle) => ExecuteAsync(
        $"INSERT INTO app_user_scopes(user_id, scope_type, scope_id) VALUES ('{user}', 'circle', '{circle}');");

    private async Task ExecuteAsync(string sql)
    {
        await using var cmd = seed.Db!.CreateCommand(sql);
        await cmd.ExecuteNonQueryAsync();
    }
}
