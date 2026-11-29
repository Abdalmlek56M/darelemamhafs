using System.Net;
using Dar.Modules.Meet.LiveKit;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dar.IntegrationTests.Meet;

/// <summary>A stand-in for LiveKit's RoomService that remembers what it was asked.</summary>
internal sealed class RecordingLiveKit : HttpMessageHandler, IHttpClientFactory
{
    public List<string> Calls { get; } = [];

    public LiveKitServerClient Client()
    {
        var options = new LiveKitOptions("https://lk.example.test", "devkey", "devsecret-at-least-32-characters-long");
        return new LiveKitServerClient(this, options, new LiveKitTokenService(options), NullLogger<LiveKitServerClient>.Instance);
    }

    public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        Calls.Add($"{request.RequestUri!.Segments[^1]} {await request.Content!.ReadAsStringAsync(ct)}");
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}") };
    }
}
