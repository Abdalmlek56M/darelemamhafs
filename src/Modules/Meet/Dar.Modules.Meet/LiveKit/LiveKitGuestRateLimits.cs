using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Per-address limits for the routes that can be called without an account.</summary>
public static class LiveKitGuestRateLimits
{
    public const string Join = "meet-guest-join";
    public const string Poll = "meet-guest-poll";
    /// <summary>In-meeting actions: chat, drawing and reading the shared state.</summary>
    public const string Live = "meet-live";
    /// <summary>The public list of live rooms on the home page.</summary>
    public const string Home = "meet-home";

    /// <summary>Several people may share one address, but nobody needs many entry requests a minute.</summary>
    public const int DefaultJoinsPerMinute = 8;
    /// <summary>A waiting page asks 15 times a minute; this leaves room for a family or a class.</summary>
    public const int DefaultPollsPerMinute = 240;
    /// <summary>A whole class behind one address, all drawing and chatting.</summary>
    public const int DefaultLivePerMinute = 3000;
    public const int DefaultHomePerMinute = 120;

    public static IServiceCollection AddLiveKitGuestRateLimits(this IServiceCollection services)
    {
        // Read when the limiter is first built, so every configuration source has been added.
        services.AddOptions<RateLimiterOptions>().Configure<IConfiguration>((options, configuration) =>
        {
            var joins = configuration.GetValue<int?>("Meet:GuestRateLimit:JoinsPerMinute") ?? DefaultJoinsPerMinute;
            var polls = configuration.GetValue<int?>("Meet:GuestRateLimit:PollsPerMinute") ?? DefaultPollsPerMinute;
            options.AddPolicy(Join, context => PerAddress(context, joins));
            options.AddPolicy(Poll, context => PerAddress(context, polls));
            var live = configuration.GetValue<int?>("Meet:LiveRateLimit:PerMinute") ?? DefaultLivePerMinute;
            options.AddPolicy(Live, context => PerAddress(context, live));
            options.AddPolicy(Home, context => PerAddress(context, DefaultHomePerMinute));
        });
        return services;
    }

    private static RateLimitPartition<string> PerAddress(HttpContext context, int permits) =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 });
}
