using Dar.Modules.Meet.Features.Internal;
using Dar.Modules.Meet.Infrastructure;
using Microsoft.Extensions.Options;

namespace Dar.Modules.Meet.LiveKit.Recording;

public sealed record MergeResultRequest(IReadOnlyList<MergedFileRequest>? Files);
public sealed record MergedFileRequest(string? Kind, string? Label, string? LocalPath, long SizeBytes, int? DurationSeconds, string? Sha256);
public sealed record MergeFailureRequest(string? Error);
public sealed record OffloadedRequest(string? ExternalUri, bool LocalRemoved);
public sealed record RawPurgedRequest(IReadOnlyList<Guid>? TrackIds);

/// <summary>
/// The queue the post-meeting worker (<c>deploy/livekit/worker</c>) uses: claim a recording to
/// merge, report the merged files or a failure, offload, and purge. Same loopback + service token
/// protection as the Meet bot; with a separate media host only this prefix is opened to it.
/// </summary>
public static class RecordingWorkerEndpoints
{
    public static RouteGroupBuilder MapRecordingWorker(this RouteGroupBuilder group)
    {
        var worker = group.MapGroup("/recordings").WithTags("meet-recording-worker");

        worker.MapPost("/claim", async Task<IResult> (
            HttpContext http, IOptions<MeetOptions> meet, IOptions<RecordingOptions> options,
            RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            if (await repo.ClaimMergeAsync(options.Value.MaxMergeAttempts, ct) is not { } job) return Results.NoContent();
            return Results.Ok(new
            {
                id = job.Recording.Id,
                roomName = job.Recording.RoomName,
                mode = job.Recording.Mode,
                startedAt = job.Recording.StartedAt,
                tracks = job.Tracks.Select(t => new
                {
                    id = t.Id, identity = t.Identity, name = t.Name, source = t.Source, kind = t.Kind,
                    path = t.FilePath, startedAt = t.StartedAt, durationMs = t.DurationMs, sizeBytes = t.SizeBytes,
                }),
            });
        });

        worker.MapPost("/{id:guid}/merged", async Task<IResult> (
            Guid id, MergeResultRequest request, HttpContext http, IOptions<MeetOptions> meet,
            RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            var files = request.Files?
                .Where(f => f.Kind is "audio" or "screen" && !string.IsNullOrWhiteSpace(f.LocalPath) && f.SizeBytes >= 0)
                .Select(f => new MergedFile(f.Kind!, f.Label?.Trim() ?? string.Empty, f.LocalPath!, f.SizeBytes, f.DurationSeconds, f.Sha256))
                .ToList() ?? [];
            if (files.Count == 0) return Results.BadRequest(new { message = "لا توجد ملفات مدمجة." });
            return await repo.CompleteMergeAsync(id, files, ct)
                ? Results.Ok(new { ok = true })
                : Results.Conflict(new { message = "التسجيل ليس قيد الدمج." });
        });

        worker.MapPost("/{id:guid}/failed", async Task<IResult> (
            Guid id, MergeFailureRequest request, HttpContext http, IOptions<MeetOptions> meet,
            IOptions<RecordingOptions> options, RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            await repo.FailMergeAsync(id, request.Error?.Trim() ?? "فشل الدمج.", options.Value.MaxMergeAttempts, ct);
            return Results.Ok(new { ok = true });
        });

        worker.MapGet("/to-offload", async Task<IResult> (
            int? minAgeMinutes, HttpContext http, IOptions<MeetOptions> meet, RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            var items = await repo.ListToOffloadAsync(Math.Clamp(minAgeMinutes ?? 30, 0, 10_080), ct);
            return Results.Ok(new { files = items.Select(i => new { fileId = i.FileId, recordingId = i.RecordingId, path = i.Path }) });
        });

        worker.MapPost("/files/{fileId:guid}/offloaded", async Task<IResult> (
            Guid fileId, OffloadedRequest request, HttpContext http, IOptions<MeetOptions> meet,
            RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            if (string.IsNullOrWhiteSpace(request.ExternalUri) || request.ExternalUri.Length > 500)
                return Results.BadRequest(new { message = "عنوان التخزين الخارجي غير صحيح." });
            return await repo.MarkOffloadedAsync(fileId, request.ExternalUri.Trim(), request.LocalRemoved, ct)
                ? Results.Ok(new { ok = true }) : Results.NotFound();
        });

        worker.MapGet("/purge", async Task<IResult> (
            HttpContext http, IOptions<MeetOptions> meet, RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            var jobs = await repo.ListPurgeJobsAsync(ct);
            return Results.Ok(new { jobs = jobs.Select(j => new { id = j.RecordingId, reason = j.Reason, paths = j.Paths, externalUris = j.ExternalUris }) });
        });

        worker.MapPost("/{id:guid}/purged", async Task<IResult> (
            Guid id, HttpContext http, IOptions<MeetOptions> meet, RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            return await repo.ConfirmPurgedAsync(id, ct) ? Results.Ok(new { ok = true }) : Results.NotFound();
        });

        worker.MapGet("/raw-purge", async Task<IResult> (
            int? keepDays, HttpContext http, IOptions<MeetOptions> meet, RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            var items = await repo.ListRawToPurgeAsync(Math.Clamp(keepDays ?? 30, 0, 3650), ct);
            return Results.Ok(new { tracks = items.Select(i => new { trackId = i.TrackId, recordingId = i.RecordingId, path = i.Path }) });
        });

        worker.MapPost("/raw-purged", async Task<IResult> (
            RawPurgedRequest request, HttpContext http, IOptions<MeetOptions> meet, RecordingWorkerRepository repo, CancellationToken ct) =>
        {
            if (BotJobEndpoints.Deny(http, meet) is { } denied) return denied;
            if (request.TrackIds is not { Count: > 0 and <= 500 } ids) return Results.BadRequest();
            await repo.ConfirmRawPurgedAsync(ids, ct);
            return Results.Ok(new { ok = true });
        });

        return group;
    }
}
