using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Media;
using Npgsql;

namespace Dar.Modules.Identity.Features.Settings;

/// <summary>
/// PUT /api/admin/settings: validates, stores a new logo in the media store (never in the database), updates the settings row and writes
/// one audit row with the settings before and after (the logo bytes are never part of it).
/// </summary>
public sealed class SettingsHandler(NpgsqlDataSource db, IMediaFileStore media, SettingsWriter writer)
{
    private const string LogoTooBig = "حجم الشعار يجب ألا يتجاوز 2 ميجابايت.";

    public async Task<IResult> SaveAsync(AdminSettingsWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (SettingsRules.Check(request) is { } invalid) return Results.ValidationProblem(invalid);
        byte[]? bytes = null; string? type = null;
        if (!string.IsNullOrWhiteSpace(request.LogoDataUrl))
        {
            if (!ImageDataUrl.TryMatch(request.LogoDataUrl, out type, out var base64)) return Problem("logoDataUrl", "الشعار يجب أن يكون PNG أو JPG أو WebP.");
            try { bytes = Convert.FromBase64String(base64); }
            catch (FormatException) { return Problem("logoDataUrl", "ملف الشعار غير صالح."); }
            if (bytes.Length > MediaOptions.DefaultMaxLogoBytes) return Problem("logoDataUrl", LogoTooBig);
            type = type.ToLowerInvariant();
            if (!MediaContentTypes.MatchesDeclared(bytes, type))
                return Problem("logoDataUrl", "محتوى الشعار لا يطابق نوع الصورة المعلن.");
        }
        MediaFileWriteResult? stored = null;
        if (bytes is not null && type is not null)
        {
            try { stored = await media.SaveLogoAsync(bytes, type, ct); }
            catch (MediaSizeLimitExceededException) { return Problem("logoDataUrl", LogoTooBig); }
        }
        var before = await writer.SnapshotAsync(ct);
        var actor = AuditActor.IdOf(principal);
        await writer.SaveAsync(request, stored, actor, ct);
        var after = await writer.SnapshotAsync(ct);
        await AuditLogWriter.WriteAsync(db, actor, principal.FindFirstValue("display_name") ?? "حساب غير معروف", "settings.update", "school_settings", null,
            detailsJson: JsonSerializer.Serialize(new { logoChanged = stored is not null || request.ClearLogo, note = "تعديل هوية الدار وسياسات النظام" }),
            beforeJson: before, afterJson: after, requestPath: "/api/admin/settings", httpMethod: "PUT", cancellationToken: ct);
        return Results.Ok(new SettingsSaved(true, "تم حفظ إعدادات الدار."));
    }

    private static IResult Problem(string field, string message) => Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}
