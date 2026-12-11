using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Modules.Meet.Application;
using Npgsql;

namespace Dar.Modules.Meet.LiveKit.Recording;

public sealed record DeleteRecordingRequest(string? Reason);

/// <summary>
/// Staff view of recorded meetings: list, details, play/download and delete. It follows the same
/// circle scope and permissions as the other recordings; every list, play, download and deletion
/// is written to the access log.
/// </summary>
public static class RecordingAdminEndpoints
{
    public static RouteGroupBuilder MapMeetRecordings(this RouteGroupBuilder group)
    {
        var recordings = group.MapGroup("/recordings").WithTags("meet-recordings");

        recordings.MapGet("", async Task<IResult> (
            Guid? circleId, int? limit, ClaimsPrincipal principal, NpgsqlDataSource data,
            RecordingFilesRepository repo, CancellationToken ct) =>
        {
            var scope = await MeetAccessScope.LoadAsync(data, principal, ct);
            var items = await repo.ListAsync(scope, circleId, limit ?? 50, ct);
            return Results.Ok(new { count = items.Count, recordings = items.Select(ToListDto) });
        }).RequireAuthorization(MeetPermissions.MediaView);

        recordings.MapGet("/{id:guid}", async Task<IResult> (
            Guid id, ClaimsPrincipal principal, NpgsqlDataSource data, RecordingFilesRepository repo, CancellationToken ct) =>
        {
            var scope = await MeetAccessScope.LoadAsync(data, principal, ct);
            var detail = await repo.GetAsync(id, scope, ct) ?? throw AppException.NotFound("التسجيل غير موجود أو تم حذفه.");
            await repo.LogAccessAsync(id, null, LiveKitRoomEndpoints.ReadCaller(principal).UserId, "list", ct);
            return Results.Ok(ToDetailDto(detail));
        }).RequireAuthorization(MeetPermissions.MediaView);

        recordings.MapGet("/files/{fileId:guid}", async Task<IResult> (
            Guid fileId, bool? download, ClaimsPrincipal principal, NpgsqlDataSource data,
            RecordingFilesRepository repo, IOptions<RecordingOptions> options, CancellationToken ct) =>
        {
            var scope = await MeetAccessScope.LoadAsync(data, principal, ct);
            var (file, recordingId) = await repo.GetFileAsync(fileId, scope, ct)
                ?? throw AppException.NotFound("الملف غير موجود أو تم حذفه.");
            if (file.LocalPath is null)
                return Results.Json(new { message = "الملف محفوظ في التخزين الخارجي ولا يُشغَّل من هنا.", externalUri = file.ExternalUri }, statusCode: StatusCodes.Status409Conflict);

            var path = ResolveUnder(options.Value.FinalRoot, file.LocalPath)
                ?? throw AppException.Forbidden("مسار الملف خارج مجلد التسجيلات.");
            if (!File.Exists(path)) throw AppException.NotFound("الملف غير موجود على القرص.");

            await repo.LogAccessAsync(recordingId, file.Id, LiveKitRoomEndpoints.ReadCaller(principal).UserId,
                download == true ? "download" : "play", ct);
            var extension = Path.GetExtension(path).ToLowerInvariant();
            return Results.File(path, ContentTypeOf(extension), download == true ? $"recording-{file.Id:N}{extension}" : null, enableRangeProcessing: true);
        }).RequireAuthorization(MeetPermissions.MediaView);

        recordings.MapDelete("/{id:guid}", async Task<IResult> (
            Guid id, [Microsoft.AspNetCore.Mvc.FromBody] DeleteRecordingRequest request, ClaimsPrincipal principal, NpgsqlDataSource data,
            RecordingFilesRepository repo, CancellationToken ct) =>
        {
            var reason = request.Reason?.Trim() ?? string.Empty;
            if (reason.Length is < 3 or > 300)
                return Results.BadRequest(new { message = "اكتب سبب الحذف (من 3 إلى 300 حرف)." });
            var scope = await MeetAccessScope.LoadAsync(data, principal, ct);
            var userId = LiveKitRoomEndpoints.ReadCaller(principal).UserId;
            if (!await repo.RequestDeleteAsync(id, scope, userId, reason, ct))
                return Results.NotFound(new { message = "التسجيل غير موجود أو ما زال قيد التسجيل." });
            await repo.LogAccessAsync(id, null, userId, "delete", ct);
            return Results.Ok(new { ok = true });
        }).RequireAuthorization(MeetPermissions.MediaDelete);

        return group;
    }

    /// <summary>The full path when it is inside the root, otherwise null; a crafted path never leaves the root.</summary>
    public static string? ResolveUnder(string root, string candidate)
    {
        var rootFull = Path.GetFullPath(root);
        var full = Path.GetFullPath(candidate);
        return full.StartsWith(rootFull.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.Ordinal)
            ? full : null;
    }

    public static string ContentTypeOf(string extension) => extension switch
    {
        ".m4a" => "audio/mp4",
        ".mp4" => "video/mp4",
        ".webm" => "video/webm",
        ".ogg" => "audio/ogg",
        ".mkv" => "video/x-matroska",
        _ => "application/octet-stream",
    };

    private static object ToListDto(RecordingListItem item) => new
    {
        id = item.Recording.Id,
        title = item.Recording.Title,
        circleId = item.Recording.CircleId,
        circleName = item.CircleName,
        mode = item.Recording.Mode,
        status = item.Recording.Status,
        startedAt = item.Recording.StartedAt,
        endedAt = item.Recording.EndedAt,
        durationSeconds = item.Recording.DurationSeconds,
        retentionUntil = item.Recording.RetentionUntil,
        fileCount = item.FileCount,
        totalBytes = item.TotalBytes,
        error = item.Recording.Error,
    };

    private static object ToDetailDto(RecordingDetail detail) => new
    {
        recording = ToListDto(new RecordingListItem(detail.Recording, detail.CircleName, detail.Files.Count, detail.Files.Sum(f => f.SizeBytes))),
        // Paths are not sent: files are reached through the permission-checked route only.
        tracks = detail.Tracks.Select(t => new
        {
            t.Id, participant = t.Name, t.Source, t.Kind, t.Status, t.SizeBytes, t.DurationMs, t.StartedAt, t.EndedAt, t.Error,
        }),
        files = detail.Files.Select(f => new
        {
            f.Id, f.Kind, f.Label, f.SizeBytes, f.DurationSeconds, f.Sha256,
            stream = f.LocalPath is null ? null : $"/api/v1/meet/recordings/files/{f.Id}",
            external = f.ExternalUri is not null,
            f.OffloadedAt,
        }),
    };
}
