using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dar.Modules.Meet.LiveKit;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace Dar.IntegrationTests.Meet;

/// <summary>
/// The anonymous guest routes against the real host and schema.
/// Requires DAR_TEST_DATABASE pointing at a disposable database.
/// </summary>
public sealed class LiveKitGuestApiTests : IAsyncLifetime
{
    private readonly LiveKitRoomSeed seed = new();
    private readonly List<IDisposable> hosts = [];

    public Task InitializeAsync() => seed.CreateAsync();

    public async Task DisposeAsync()
    {
        foreach (var host in hosts) host.Dispose();
        await seed.DisposeAsync();
    }

    [Fact]
    public async Task ARoomNotOpenToGuests_LooksLikeNoRoomAtAll()
    {
        if (seed.Db is null) return;
        using var client = Client();

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Url(""))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await JoinAsync(client, "ZZ-TEST ضيف")).StatusCode);
    }

    [Fact]
    public async Task AGuestWaitsEvenWithTheWaitingRoomOff_ThenEntersWhenAdmitted()
    {
        if (seed.Db is null) return;
        await OpenToGuestsAsync();
        using var client = Client();
        var key = await KeyAsync(client, "ZZ-TEST ضيف");

        var waiting = await TokenAsync(client, key);
        Assert.False(waiting.GetProperty("admitted").GetBoolean());
        Assert.Equal("pending", waiting.GetProperty("admissionStatus").GetString());
        Assert.False(waiting.TryGetProperty("token", out _));

        var listed = Assert.Single(await seed.Participants.ListParticipantsAsync(seed.RoomId, default));
        Assert.True(listed.IsGuest);
        Assert.True(listed.IsWaiting);

        await seed.Participants.ModerateParticipantAsync(seed.RoomId, listed.UserId, "admit", default);
        var admitted = await TokenAsync(client, key);
        Assert.True(admitted.GetProperty("admitted").GetBoolean());
        Assert.False(admitted.GetProperty("allowStudentScreenshare").GetBoolean());
        Assert.NotEmpty(admitted.GetProperty("token").GetString()!);
    }

    [Fact]
    public async Task ABannedGuest_CannotComeBackWithANewNameOrAClearedBrowser()
    {
        if (seed.Db is null) return;
        await OpenToGuestsAsync();
        using var client = Client();
        var key = await KeyAsync(client, "ZZ-TEST أول");
        var guest = Assert.Single(await seed.Participants.ListParticipantsAsync(seed.RoomId, default));
        await seed.Participants.ModerateParticipantAsync(seed.RoomId, guest.UserId, "ban", default);

        Assert.Equal("banned", (await TokenAsync(client, key)).GetProperty("admissionStatus").GetString());
        Assert.Equal(HttpStatusCode.Forbidden, (await JoinAsync(client, "ZZ-TEST اسم آخر")).StatusCode);
    }

    [Fact]
    public async Task AnUnknownKey_IsRefused()
    {
        if (seed.Db is null) return;
        await OpenToGuestsAsync();
        using var client = Client();

        var response = await SendAsync(client, "token", "not-a-key");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task EntryRequests_AreRateLimited()
    {
        if (seed.Db is null) return;
        await OpenToGuestsAsync();
        using var client = Client(joinsPerMinute: 2);

        Assert.Equal(HttpStatusCode.OK, (await JoinAsync(client, "ZZ-TEST واحد")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await JoinAsync(client, "ZZ-TEST اثنان")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await JoinAsync(client, "ZZ-TEST ثلاثة")).StatusCode);
    }

    private HttpClient Client(int joinsPerMinute = 50)
    {
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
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
                ["Meet:GuestRateLimit:JoinsPerMinute"] = joinsPerMinute.ToString(),
            }));
        });
        hosts.Add(factory);
        return factory.CreateClient();
    }

    private async Task OpenToGuestsAsync()
    {
        await using var cmd = seed.Db!.CreateCommand(
            "UPDATE livekit_rooms SET access_mode = 'public', guest_access = TRUE, waiting_room_enabled = FALSE WHERE id = @r;");
        cmd.Parameters.AddWithValue("r", seed.RoomId);
        await cmd.ExecuteNonQueryAsync();
    }

    private string Url(string path) => $"/api/v1/rooms/{seed.InviteCode}/guest{path}";

    private Task<HttpResponseMessage> JoinAsync(HttpClient client, string name) =>
        client.PostAsJsonAsync(Url("/join"), new { name });

    private async Task<string> KeyAsync(HttpClient client, string name)
    {
        var response = await JoinAsync(client, name);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("guestKey").GetString()!;
    }

    private Task<HttpResponseMessage> SendAsync(HttpClient client, string path, string key)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, Url($"/{path}"));
        request.Headers.Add(LiveKitGuestEndpoints.KeyHeader, key);
        return client.SendAsync(request);
    }

    private async Task<JsonElement> TokenAsync(HttpClient client, string key)
    {
        var response = await SendAsync(client, "token", key);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}
