using System.Text;
using System.Text.Json;
using Dar.Modules.Meet.LiveKit;

namespace Dar.UnitTests.Meet;

public sealed class LiveKitGuestPolicyTests
{
    [Theory]
    [InlineData("  منى   أحمد ", "منى أحمد")]
    [InlineData("Ali‮\u0007", "Ali")]
    [InlineData("أ", null)]
    [InlineData("12345", null)]
    [InlineData("   ", null)]
    [InlineData(null, null)]
    public void Cleans_the_name_a_guest_types(string? raw, string? expected) =>
        Assert.Equal(expected, LiveKitGuestPolicy.CleanName(raw));

    [Fact]
    public void Refuses_a_name_that_is_too_long() =>
        Assert.Null(LiveKitGuestPolicy.CleanName(new string('م', LiveKitGuestPolicy.MaxNameLength + 1)));

    [Fact]
    public void Device_keys_are_unique_and_only_their_hash_is_comparable()
    {
        var key = LiveKitGuestPolicy.NewDeviceKey();
        Assert.NotEqual(key, LiveKitGuestPolicy.NewDeviceKey());
        Assert.NotEqual(key, LiveKitGuestPolicy.HashDeviceKey(key));
        Assert.Equal(LiveKitGuestPolicy.HashDeviceKey(key), LiveKitGuestPolicy.HashDeviceKey(key));
        Assert.NotEqual(
            LiveKitGuestPolicy.HashNetwork("203.0.113.5", "secret-a"),
            LiveKitGuestPolicy.HashNetwork("203.0.113.5", "secret-b"));
    }

    [Theory]
    [InlineData(false, true, true)]
    [InlineData(true, true, false)]
    public void Guests_are_never_open_in_a_children_circle(bool children, bool requested, bool expected)
    {
        var settings = LiveKitRoomPolicy.ResolveSettings(children, "private", false, false, requested);
        Assert.Equal(expected, settings.GuestAccess);
        if (expected) Assert.Equal("public", settings.AccessMode);
    }

    [Fact]
    public void A_guest_cannot_share_the_screen_even_when_students_may()
    {
        var sources = LiveKitRoomPolicy.ResolvePublishSources(false, false, true, false, false, isGuest: true);
        Assert.Equal(["camera", "microphone"], sources);
    }

    [Fact]
    public void The_token_says_who_is_a_guest()
    {
        var tokens = new LiveKitTokenService(new LiveKitOptions("wss://lk.example.test", "devkey", "devsecret-at-least-32-characters-long"));
        var token = tokens.MintParticipantToken("dar-1", "g-1", "ضيف", false, ["microphone"], isGuest: true);

        var payload = token.Split('.')[1].Replace('-', '+').Replace('_', '/');
        payload = payload.PadRight(payload.Length + (4 - payload.Length % 4) % 4, '=');
        using var document = JsonDocument.Parse(Encoding.UTF8.GetString(Convert.FromBase64String(payload)));
        using var metadata = JsonDocument.Parse(document.RootElement.GetProperty("metadata").GetString()!);
        Assert.True(metadata.RootElement.GetProperty("guest").GetBoolean());
        Assert.Equal("participant", metadata.RootElement.GetProperty("role").GetString());
    }
}
