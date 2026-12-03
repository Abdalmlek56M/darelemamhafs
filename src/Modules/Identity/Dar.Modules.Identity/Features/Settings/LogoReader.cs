using Dar.Common.Media;

namespace Dar.Modules.Identity.Features.Settings;

/// <summary>
/// The logo of a settings row as a data URL, read from the file store first. A row that still holds only the old database bytes is
/// moved to a file on first read (the same lazy migration as the legacy API); a recorded file that has vanished is written again from
/// those bytes. The text it returns is identical on both hosts.
/// </summary>
public sealed class LogoReader(IMediaFileStore media, MediaBackfillService backfill)
{
    public async Task<string?> ReadAsync(string? filePath, string? contentType, bool hasLegacyBytes, CancellationToken ct)
    {
        var effective = contentType ?? MediaContentTypes.Png;
        if (filePath is not null)
        {
            if (await media.ReadAsync(filePath, ct) is { } bytes) return ImageDataUrl.From(bytes, effective);
            if (!hasLegacyBytes) return null;
            var repaired = await backfill.RepairLogoFileAsync(ct);
            return repaired is null ? null : ImageDataUrl.From(repaired.Content, contentType ?? repaired.ContentType);
        }
        if (!hasLegacyBytes) return null;
        var migrated = await backfill.MigrateLogoAsync(ct);
        return migrated is null ? null : ImageDataUrl.From(migrated.Content, contentType ?? migrated.ContentType);
    }
}
