namespace Dar.Common.Media;

/// <summary>
/// Decides whether a media root can keep uploaded files across restarts and deploys.
/// Pure path logic: nothing is created, moved or deleted here.
/// </summary>
public static class MediaRootPolicy
{
    private static readonly string[] UnixTemporaryRoots = ["/tmp", "/var/tmp", "/run", "/dev/shm"];

    /// <summary>Returns why the root is not durable, or null when it looks persistent.</summary>
    /// <param name="configuredRoot">The raw configured value (may be null or blank).</param>
    /// <param name="resolvedRoot">The absolute directory the application will use.</param>
    /// <param name="tempDirectory">The process temporary directory.</param>
    /// <param name="applicationDirectory">The published binaries directory (replaced on deploy).</param>
    public static string? FindProblem(
        string? configuredRoot, string resolvedRoot, string tempDirectory, string applicationDirectory)
    {
        if (string.IsNullOrWhiteSpace(configuredRoot))
            return "Media__RootPath is not set, so the temporary directory is used";
        if (IsSameOrBelow(resolvedRoot, tempDirectory) || UnixTemporaryRoots.Any(t => IsSameOrBelow(resolvedRoot, t)))
            return "Media__RootPath is inside a temporary directory";
        if (IsSameOrBelow(resolvedRoot, applicationDirectory))
            return "Media__RootPath is inside the application directory, which a deploy replaces";
        return null;
    }

    private static bool IsSameOrBelow(string path, string parent)
    {
        if (string.IsNullOrWhiteSpace(parent)) return false;
        var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        var child = WithSeparator(Path.GetFullPath(path));
        return child.StartsWith(WithSeparator(Path.GetFullPath(parent)), comparison);
    }

    private static string WithSeparator(string path) =>
        Path.EndsInDirectorySeparator(path) ? path : path + Path.DirectorySeparatorChar;
}
