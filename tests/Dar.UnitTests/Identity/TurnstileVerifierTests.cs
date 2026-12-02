using System.Net;
using Dar.Modules.Identity.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace Dar.UnitTests;

/// <summary>
/// Characterization of the Turnstile server-side check. The same class serves the legacy login and the
/// new host, so these answers must stay identical wherever the class lives. Tokens are unique per test
/// because consumed tokens are remembered process-wide (single use).
/// </summary>
public sealed class TurnstileVerifierTests
{
    private sealed class FakeHandler(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult(answer(request));
        }
    }

    private sealed class FakeFactory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body) };

    private static string Ok(string hostname = "school.test", string action = "login") =>
        $"{{\"success\":true,\"hostname\":\"{hostname}\",\"action\":\"{action}\"}}";

    private static (TurnstileVerifier Verifier, FakeHandler Handler) Build(
        Func<HttpRequestMessage, HttpResponseMessage> answer, Dictionary<string, string?>? extra = null)
    {
        var settings = new Dictionary<string, string?>
        {
            ["Auth:Turnstile:Enabled"] = "true",
            ["Auth:Turnstile:SecretKey"] = "test-secret",
            ["Auth:Turnstile:ExpectedHostname"] = "school.test",
        };
        foreach (var pair in extra ?? []) settings[pair.Key] = pair.Value;
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
        var handler = new FakeHandler(answer);
        return (new TurnstileVerifier(new FakeFactory(handler), configuration, NullLogger<TurnstileVerifier>.Instance), handler);
    }

    private static string NewToken() => Guid.NewGuid().ToString("N");

    [Fact]
    public async Task DisabledFeatureAllowsWithoutCallingCloudflare()
    {
        var (verifier, handler) = Build(_ => Json(Ok()), new() { ["Auth:Turnstile:Enabled"] = "false" });
        Assert.Equal(TurnstileCheck.Disabled, await verifier.VerifyAsync(NewToken(), null, default));
        Assert.Equal(0, handler.Calls);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task EmptyTokenIsRejectedWithoutCallingCloudflare(string? token)
    {
        var (verifier, handler) = Build(_ => Json(Ok()));
        Assert.Equal(TurnstileCheck.Rejected, await verifier.VerifyAsync(token, null, default));
        Assert.Equal(0, handler.Calls);
    }

    [Fact]
    public async Task OversizedTokenIsRejected()
    {
        var (verifier, handler) = Build(_ => Json(Ok()));
        Assert.Equal(TurnstileCheck.Rejected, await verifier.VerifyAsync(new string('a', 4097), null, default));
        Assert.Equal(0, handler.Calls);
    }

    [Fact]
    public async Task MatchingHostnameAndActionAllowsAndSendsTheSecretAndIp()
    {
        string? sent = null;
        var (verifier, _) = Build(request =>
        {
            sent = request.Content!.ReadAsStringAsync().Result;
            return Json(Ok());
        });
        Assert.Equal(TurnstileCheck.Allowed, await verifier.VerifyAsync(NewToken(), "203.0.113.9", default));
        Assert.Contains("secret=test-secret", sent);
        Assert.Contains("remoteip=203.0.113.9", sent);
    }

    [Fact]
    public async Task ASuccessfulTokenCannotBeReplayed()
    {
        var (verifier, handler) = Build(_ => Json(Ok()));
        var token = NewToken();
        Assert.Equal(TurnstileCheck.Allowed, await verifier.VerifyAsync(token, null, default));
        Assert.Equal(TurnstileCheck.Rejected, await verifier.VerifyAsync(token, null, default));
        Assert.Equal(1, handler.Calls);
    }

    [Theory]
    [InlineData("other.test", "login")]
    [InlineData("school.test", "signup")]
    public async Task WrongHostnameOrActionIsRejected(string hostname, string action)
    {
        var (verifier, _) = Build(_ => Json(Ok(hostname, action)));
        Assert.Equal(TurnstileCheck.Rejected, await verifier.VerifyAsync(NewToken(), null, default));
    }

    [Fact]
    public async Task HostnameComparisonIgnoresCaseButActionDoesNot()
    {
        var (verifier, _) = Build(_ => Json(Ok("SCHOOL.test")));
        Assert.Equal(TurnstileCheck.Allowed, await verifier.VerifyAsync(NewToken(), null, default));
        var (strict, _) = Build(_ => Json(Ok(action: "LOGIN")));
        Assert.Equal(TurnstileCheck.Rejected, await strict.VerifyAsync(NewToken(), null, default));
    }

    [Fact]
    public async Task ARefusalFromCloudflareIsRejected()
    {
        var (verifier, _) = Build(_ => Json("{\"success\":false,\"error-codes\":[\"invalid-input-response\"]}"));
        Assert.Equal(TurnstileCheck.Rejected, await verifier.VerifyAsync(NewToken(), null, default));
    }

    [Fact]
    public async Task MissingSecretFailsClosedWithoutCallingCloudflare()
    {
        var (verifier, handler) = Build(_ => Json(Ok()), new() { ["Auth:Turnstile:SecretKey"] = null });
        Assert.Equal(TurnstileCheck.UnavailableRejected, await verifier.VerifyAsync(NewToken(), null, default));
        Assert.Equal(0, handler.Calls);
    }

    [Theory]
    [InlineData(null, TurnstileCheck.UnavailableAllowed)]
    [InlineData("true", TurnstileCheck.UnavailableAllowed)]
    [InlineData("false", TurnstileCheck.UnavailableRejected)]
    public async Task UpstreamFailureFollowsTheFailOpenSetting(string? failOpen, TurnstileCheck expected)
    {
        var (verifier, _) = Build(_ => Json("{}", HttpStatusCode.BadGateway), new() { ["Auth:Turnstile:FailOpen"] = failOpen });
        Assert.Equal(expected, await verifier.VerifyAsync(NewToken(), null, default));
    }

    [Fact]
    public async Task MalformedJsonIsAnUpstreamFailureNotARejection()
    {
        var (verifier, _) = Build(_ => Json("<html>not json</html>"));
        Assert.Equal(TurnstileCheck.UnavailableAllowed, await verifier.VerifyAsync(NewToken(), null, default));
        var (closed, _) = Build(_ => Json("<html>not json</html>"), new() { ["Auth:Turnstile:FailOpen"] = "false" });
        Assert.Equal(TurnstileCheck.UnavailableRejected, await closed.VerifyAsync(NewToken(), null, default));
    }

    [Fact]
    public async Task ExposesTheEnabledFlagAndSiteKeyFromConfiguration()
    {
        var (verifier, _) = Build(_ => Json(Ok()), new() { ["Auth:Turnstile:SiteKey"] = "site-123" });
        Assert.True(verifier.Enabled);
        Assert.Equal("site-123", verifier.SiteKey);
    }
}
