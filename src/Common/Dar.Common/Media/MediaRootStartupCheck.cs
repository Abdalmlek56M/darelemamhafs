using Microsoft.Extensions.Logging;

namespace Dar.Common.Media;

/// <summary>
/// Production start-up guard: a media root that does not survive a restart is refused when
/// <see cref="MediaOptions.RequirePersistentRoot"/> is set, and loudly reported otherwise so an
/// already running install keeps working until the operator has copied its files.
/// </summary>
public static class MediaRootStartupCheck
{
    public static void Run(MediaOptions options, string resolvedRoot, bool isProduction, ILogger logger)
    {
        if (!isProduction) return;

        var problem = MediaRootPolicy.FindProblem(
            options.RootPath, resolvedRoot, Path.GetTempPath(), AppContext.BaseDirectory);
        if (problem is null) return;

        var message = $"{problem} ({resolvedRoot}). Uploaded files can be lost on restart or deploy. " +
                      "Copy existing files to a persistent directory first, then set Media__RootPath.";
        if (options.RequirePersistentRoot) throw new MediaRootUnavailableException(message);
        logger.LogCritical("MEDIA STORAGE IS NOT PERSISTENT: {MediaRootProblem}", message);
    }
}
