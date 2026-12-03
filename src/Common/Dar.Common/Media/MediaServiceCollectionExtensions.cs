using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Dar.Common.Media;

/// <summary>
/// One registration of the media store for both hosts, so the legacy API and the new API read and write the same files under the same
/// root (Media:RootPath) with the same rules: options, the content-addressed store, the receipt image hook, the lazy BYTEA-to-file
/// migration and, only when asked for, the one-off startup backfill.
/// </summary>
public static class MediaServiceCollectionExtensions
{
    public static MediaOptions AddDarMedia(this IServiceCollection services, IConfiguration configuration)
    {
        var options = MediaOptionsBinder.FromConfiguration(configuration);
        services.AddSingleton(options);
        services.AddSingleton<IMediaFileStore, MediaFileStore>();
        services.AddSingleton<IReceiptImageProcessor, PassThroughReceiptImageProcessor>();
        services.AddSingleton<MediaBackfillService>();
        if (options.BackfillOnStartup) services.AddHostedService<MediaBackfillWorker>();
        return options;
    }

    /// <summary>Creates the store now (a bad or read-only root fails the start, not the first upload) and runs the persistence check.</summary>
    public static void CheckDarMediaRoot(this WebApplication app, MediaOptions options)
    {
        var store = app.Services.GetRequiredService<IMediaFileStore>();
        app.Logger.LogInformation("Media file storage root resolved to {MediaRoot}", store.RootPath);
        MediaRootStartupCheck.Run(options, store.RootPath, app.Environment.IsProduction(), app.Logger);
    }
}
