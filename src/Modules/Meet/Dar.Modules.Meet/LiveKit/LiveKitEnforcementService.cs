using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Runs the enforcement sweep every few seconds while LiveKit is configured.</summary>
public sealed class LiveKitEnforcementService(
    IServiceScopeFactory scopes,
    LiveKitOptions options,
    ILogger<LiveKitEnforcementService> logger) : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.IsConfigured) return;
        using var timer = new PeriodicTimer(Interval);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<LiveKitHostSeatEnforcer>().SweepAsync(stoppingToken);
                await scope.ServiceProvider.GetRequiredService<LiveKitSeatEnforcer>().SweepAsync(stoppingToken);
                await scope.ServiceProvider.GetRequiredService<LiveKitRoomJanitor>().SweepAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning("LiveKit enforcement sweep failed: {Message}", ex.Message);
            }
        }
    }
}
