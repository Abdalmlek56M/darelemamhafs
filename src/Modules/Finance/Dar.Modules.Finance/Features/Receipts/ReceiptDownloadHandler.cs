using Dar.Common.Domain;
using Dar.Common.Media;
using Dar.Modules.Finance.Persistence;

namespace Dar.Modules.Finance.Features.Receipts;

/// <summary>
/// GET /api/payments/{id}/receipt (finance.read): the receipt image from the file store. A receipt that still lives only in the old
/// database column is written to a file on its first download (hash checked by the migration service) and a recorded file that has
/// vanished is written again from the untouched bytes; either way the original bytes are served unchanged, never cached.
/// </summary>
public sealed class ReceiptDownloadHandler(ReceiptRepository receipts, IMediaFileStore media, MediaBackfillService backfill)
{
    private const string Missing = "لا يوجد إيصال محفوظ لحركة التحصيل.";

    public async Task<IResult> DownloadAsync(Guid id, bool? download, HttpContext http, CancellationToken ct)
    {
        if (await receipts.FindAsync(id, ct) is not { } stored) return Results.NotFound(new ApiMessage(Missing));
        var type = stored.ContentType;
        var data = stored.FilePath is null ? null : await media.ReadAsync(stored.FilePath, ct);
        if (data is null && stored.HasLegacyBytes)
        {
            var migrated = stored.FilePath is null ? await backfill.MigrateReceiptAsync(id, ct) : await backfill.RepairReceiptFileAsync(id, ct);
            if (migrated is not null) { data = migrated.Content; type ??= migrated.ContentType; }
        }
        if (data is null) return Results.NotFound(new ApiMessage(Missing));

        http.Response.Headers["Content-Disposition"] = $"{(download == true ? "attachment" : "inline")}; filename*=UTF-8''{Uri.EscapeDataString(stored.FileName)}";
        http.Response.Headers["Cache-Control"] = "private, no-store";
        http.Response.Headers["X-Content-Type-Options"] = "nosniff";
        return Results.File(data, type ?? MediaContentTypes.OctetStream);
    }
}
