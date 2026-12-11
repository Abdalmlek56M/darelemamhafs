using Microsoft.Extensions.Options;

namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>
/// The safety net under the webhooks: every few seconds it looks again at each room that is
/// recording (or should be), and now and then it expires recordings past their retention date.
/// </summary>
public sealed class RecordingSweepService(
    IServiceScopeFactory scopes,
    LiveKitOptions livekit,
    IOptions<RecordingOptions> options,
    ILogger<RecordingSweepService> logger) : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);
    private const int ExpireEverySweeps = 60;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!livekit.IsConfigured || !options.Value.Enabled) return;
        logger.LogInformation("LiveKit recording is enabled (default mode {Mode}).", options.Value.EffectiveDefaultMode);
        using var timer = new PeriodicTimer(Interval);
        var sweeps = 0;
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var repo = scope.ServiceProvider.GetRequiredService<RecordingRepository>();
                var coordinator = scope.ServiceProvider.GetRequiredService<RecordingCoordinator>();
                foreach (var roomId in await repo.ListRoomsToWatchAsync(stoppingToken))
                    await coordinator.ReconcileAsync(roomId, stoppingToken);
                if (++sweeps % ExpireEverySweeps == 0)
                    await scope.ServiceProvider.GetRequiredService<RecordingFilesRepository>().ExpireDueAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning("Recording sweep failed: {Message}", ex.Message);
            }
        }
    }
}
