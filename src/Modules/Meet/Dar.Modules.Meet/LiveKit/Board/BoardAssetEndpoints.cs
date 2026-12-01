using System.Security.Claims;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Uploading and reading board images. The type is decided from the bytes themselves.</summary>
public static class BoardAssetEndpoints
{
    public static IEndpointRouteBuilder MapBoardAssetEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapLiveRoomGroup();

        group.MapPost("/assets", async Task<IResult> (
            string inviteCode, ClaimsPrincipal principal, HttpRequest http,
            RoomCallerResolver callers, RoomStateRepository states, BoardAssetRepository assets,
            LiveUserRateLimits limits, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, http, ct);
            if (caller is null) return refusal!;
            if (!limits.TryUploadAsset(caller.Identity)) return LiveUserRateLimits.Refused();
            if (!caller.PermissionsIn((await states.GetAsync(caller.Room.Id, ct)).State).Files)
                return Results.Json(new { message = "المضيف لم يسمح لك بمشاركة الملفات." }, statusCode: StatusCodes.Status403Forbidden);
            var content = await ReadLimitedAsync(http, ct);
            if (content is null) return Results.BadRequest(new { message = "حجم الصورة أكبر من 3 ميجابايت." });
            if (BoardAssetRepository.SniffImageType(content) is not { } type)
                return Results.BadRequest(new { message = "نوع الملف غير مدعوم. ارفع صورة PNG أو JPG." });
            var id = await assets.AddAsync(caller.Room.Id, caller.Identity, type, content, ct);
            return id is null
                ? Results.Conflict(new { message = "وصلت لأقصى عدد من الصور في هذا الاجتماع." })
                : Results.Ok(new { id });
        });

        group.MapGet("/assets/{assetId:guid}", async Task<IResult> (
            string inviteCode, Guid assetId, ClaimsPrincipal principal, HttpContext context,
            RoomCallerResolver callers, BoardAssetRepository assets, LiveUserRateLimits limits, CancellationToken ct) =>
        {
            var (caller, refusal) = await callers.ResolveAsync(inviteCode, principal, context.Request, ct);
            if (caller is null) return refusal!;
            if (!limits.TryReadAsset(caller.Identity)) return LiveUserRateLimits.Refused();
            var asset = await assets.GetAsync(caller.Room.Id, assetId, ct);
            if (asset is null) return Results.NotFound(new { message = "الصورة غير موجودة." });
            context.Response.Headers.CacheControl = "private, max-age=3600";
            context.Response.Headers.XContentTypeOptions = "nosniff";
            return Results.File(asset.Content, asset.ContentType);
        });

        return app;
    }

    /// <summary>The request body, or null once it passes the size limit.</summary>
    private static async Task<byte[]?> ReadLimitedAsync(HttpRequest http, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await http.Body.ReadAsync(chunk, ct)) > 0)
        {
            if (buffer.Length + read > BoardAssetRepository.MaxBytes) return null;
            buffer.Write(chunk, 0, read);
        }
        return buffer.ToArray();
    }
}
