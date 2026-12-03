using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// Enforces the trash retention setting on a timer (the job dar-legacy has always run): every interval it purges the items whose
/// expires_at has passed; financial records are retained by <see cref="TrashPurgeExpiredService"/>. It is registered only when
/// <c>Trash:AutoPurge:Enabled</c> is true, so during the strangler period exactly ONE host runs it (legacy until the cutover, then this one).
/// </summary>
public sealed class TrashPurgeWorker(IServiceScopeFactory scopes, TrashPurgeSchedule schedule, ILogger<TrashPurgeWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(schedule.StartupDelay, stoppingToken); }
        catch (OperationCanceledException) { return; }
        while (!stoppingToken.IsCancellationRequested)
        {
            await RunOnceAsync(stoppingToken);
            try { await Task.Delay(schedule.Interval, stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }

    private async Task RunOnceAsync(CancellationToken ct)
    {
        try
        {
            using var scope = scopes.CreateScope();
            await scope.ServiceProvider.GetRequiredService<TrashPurgeExpiredService>().PurgeAsync(ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
        catch (Exception exception) { logger.LogWarning(exception, "Trash auto-purge iteration failed."); }
    }
}

/// <summary>Timing of the auto-purge: a two minute start-up delay and Trash:PurgeIntervalMinutes (5 to 10080, default 360), as dar-legacy.</summary>
public sealed record TrashPurgeSchedule(TimeSpan StartupDelay, TimeSpan Interval)
{
    public const int DefaultIntervalMinutes = 360;

    public static TrashPurgeSchedule From(int? configuredMinutes) =>
        new(TimeSpan.FromMinutes(2), TimeSpan.FromMinutes(configuredMinutes is >= 5 and <= 10080 ? configuredMinutes.Value : DefaultIntervalMinutes));
}
