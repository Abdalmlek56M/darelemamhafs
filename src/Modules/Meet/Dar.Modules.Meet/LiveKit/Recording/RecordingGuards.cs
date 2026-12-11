namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>Capacity checks before a track starts. Pure, so they are tested without a disk.</summary>
public static class RecordingGuards
{
    public const long BytesPerGb = 1024L * 1024 * 1024;

    public static bool HasRoom(long freeBytes, int minFreeGb) => minFreeGb <= 0 || freeBytes >= minFreeGb * BytesPerGb;

    public static bool UnderLimit(int activeTracks, int maxActive) => maxActive <= 0 || activeTracks < maxActive;

    /// <summary>Free bytes of the raw directory's disk, or long.MaxValue when it is not on this host.</summary>
    public static long FreeBytes(string rawRoot)
    {
        try
        {
            return Directory.Exists(rawRoot) ? new DriveInfo(rawRoot).AvailableFreeSpace : long.MaxValue;
        }
        catch (Exception ex) when (ex is IOException or ArgumentException or UnauthorizedAccessException)
        {
            return long.MaxValue;
        }
    }

    /// <summary>
    /// A recording is closed when the meeting ended, or when nothing is being written and nothing
    /// that could be recorded is published any more for this long.
    /// </summary>
    public static bool ShouldClose(bool roomEnded, bool anyRecordableLive, DateTimeOffset lastActivity, DateTimeOffset now, int idleMinutes) =>
        roomEnded || (!anyRecordableLive && now - lastActivity >= TimeSpan.FromMinutes(idleMinutes));
}
