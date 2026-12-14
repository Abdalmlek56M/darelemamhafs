using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Media;
using Npgsql;

namespace Dar.Modules.Identity.Features.Settings;

/// <summary>
/// GET and PUT /api/auth/profile/avatar: the signed-in account's own picture. A new picture goes to the media store (content-addressed
/// file) and only its path, size and type to the account row. A picture that still lives only in the old database column is moved to a
/// file on first read, as the legacy API does; no picture at all answers 204 so the browser console stays clean.
/// </summary>
public sealed class AvatarHandler(NpgsqlDataSource db, IMediaFileStore media, MediaBackfillService backfill)
{
    private const string TooBig = "حجم الصورة يجب ألا يتجاوز 2 ميجابايت.";

    public async Task<IResult> GetAsync(ClaimsPrincipal principal, CancellationToken ct)
    {
        if (AuditActor.IdOf(principal) is not { } id) return Results.Unauthorized();
        string? path, type; bool legacy;
        await using (var command = db.CreateCommand("SELECT avatar_file_path,avatar_content_type,(avatar_data IS NOT NULL) FROM app_users WHERE id=@id AND is_active=TRUE;"))
        {
            command.Parameters.AddWithValue("id", id);
            await using var reader = await command.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return Results.NotFound();
            path = reader.IsDBNull(0) ? null : reader.GetString(0);
            type = reader.IsDBNull(1) ? null : reader.GetString(1);
            legacy = reader.GetBoolean(2);
        }
        var bytes = path is null ? null : await media.ReadAsync(path, ct);
        if (bytes is null && legacy)
        {
            var migrated = path is null ? await backfill.MigrateAvatarAsync(id, ct) : await backfill.RepairAvatarFileAsync(id, ct);
            if (migrated is not null) { bytes = migrated.Content; type ??= migrated.ContentType; }
        }
        return bytes is null ? Results.NoContent() : Results.File(bytes, type ?? MediaContentTypes.Png, enableRangeProcessing: false);
    }

    public async Task<IResult> SaveAsync(ProfileAvatarRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (AuditActor.IdOf(principal) is not { } id) return Results.Unauthorized();
        if (!ImageDataUrl.TryMatch(request.DataUrl, out var type, out var base64))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["dataUrl"] = ["اختر صورة PNG أو JPG أو WebP."] });
        byte[] bytes;
        try { bytes = Convert.FromBase64String(base64); }
        catch (FormatException) { return Results.BadRequest(new ApiMessage("الصورة غير صالحة.")); }
        if (bytes.Length > MediaOptions.DefaultMaxAvatarBytes) return Results.BadRequest(new ApiMessage(TooBig));
        var normalizedType = type.ToLowerInvariant();
        if (!MediaContentTypes.MatchesDeclared(bytes, normalizedType))
            return Results.BadRequest(new ApiMessage("محتوى الصورة لا يطابق نوعها. اختر صورة PNG أو JPG أو WebP صالحة."));
        MediaFileWriteResult stored;
        try { stored = await media.SaveAvatarAsync(bytes, normalizedType, ct); }
        catch (MediaSizeLimitExceededException) { return Results.BadRequest(new ApiMessage(TooBig)); }
        await using var update = db.CreateCommand("UPDATE app_users SET avatar_file_path=@path,avatar_size_bytes=@size,avatar_content_type=@type,updated_at=now() WHERE id=@id AND is_active=TRUE;");
        update.Parameters.AddWithValue("path", stored.RelativePath);
        update.Parameters.AddWithValue("size", stored.SizeBytes);
        update.Parameters.AddWithValue("type", stored.ContentType);
        update.Parameters.AddWithValue("id", id);
        if (await update.ExecuteNonQueryAsync(ct) == 0) return Results.NotFound();
        await AuditLogWriter.WriteAsync(db, id, principal.FindFirstValue("display_name"), "profile.avatar.update", "app_users", id,
            afterJson: JsonSerializer.Serialize(new { avatarUpdated = true }), requestPath: "/api/auth/profile/avatar", httpMethod: "PUT", canRestore: false, cancellationToken: ct);
        return Results.Ok(new AvatarSaved(true));
    }
}
