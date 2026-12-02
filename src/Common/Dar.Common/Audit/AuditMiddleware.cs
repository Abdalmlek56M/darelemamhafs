using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace Dar.Common.Audit;

/// <summary>Which request paths a host audits: the legacy host audits all of /api, the new host only the ported legacy-contract routes.</summary>
public sealed record AuditScope(Func<PathString, bool> Applies)
{
    public static AuditScope AllApi { get; } = new(path => path.StartsWithSegments("/api"));
}

/// <summary>
/// Captures successful write requests with actor, route, time and row snapshots where supported, and
/// refuses the old direct DELETE of business records (they go through the trash API first).
/// Moved from the legacy host with the same behaviour; see AuditMiddlewareCharacterizationTests.
/// </summary>
public sealed class AuditMiddleware(RequestDelegate next, ILogger<AuditMiddleware> logger, AuditScope scope)
{
    public const string DirectDeleteMessage = "الحذف المباشر معطّل لحماية السجلات. انقل السجل إلى سلة المهملات من لوحة الإدارة أولًا.";

    private static readonly string[] ExcludedPrefixes =
        ["/api/auth", "/api/setup", "/api/admin/backups", "/api/admin/trash", "/api/admin/audit-log"];

    public async Task InvokeAsync(HttpContext context)
    {
        var method = context.Request.Method.ToUpperInvariant();
        var inScope = scope.Applies(context.Request.Path);
        if (inScope && IsDirectDelete(context.Request.Path, method))
        {
            context.Response.StatusCode = StatusCodes.Status409Conflict;
            await context.Response.WriteAsJsonAsync(new { message = DirectDeleteMessage }, context.RequestAborted);
            return;
        }
        if (!inScope || method is not ("POST" or "PUT" or "PATCH" or "DELETE") || IsExcluded(context.Request.Path))
        {
            await next(context);
            return;
        }
        await AuditAsync(context, context.RequestServices.GetRequiredService<NpgsqlDataSource>(), method);
    }

    // Business records may only leave through the trash API; the other DELETE route deactivates accounts.
    private static bool IsDirectDelete(PathString path, string method) =>
        method == "DELETE" && !path.StartsWithSegments("/api/admin/trash") && !path.StartsWithSegments("/api/admin/users");

    private static bool IsExcluded(PathString path) => ExcludedPrefixes.Any(prefix => path.StartsWithSegments(prefix));

    private async Task AuditAsync(HttpContext context, NpgsqlDataSource db, string method)
    {
        var ct = context.RequestAborted;
        var path = context.Request.Path.Value ?? "/api";
        var body = await AuditRequestBody.ReadJsonAsync(context.Request, ct);
        var target = AuditTarget.Resolve(path, body);
        if (target is not null) target = await target.WithNaturalKeyAsync(db, path, method, body, ct);
        var startedAt = DateTimeOffset.UtcNow;
        var before = await SnapshotOrNullAsync(db, target, path, "pre", ct);

        var responseText = await BufferedResponse.RunAsync(context, next);
        if (context.Response.StatusCode is < 200 or >= 300) return;
        await RecordAsync(context, db, method, path, body, target, before, responseText, startedAt);
    }

    private async Task RecordAsync(HttpContext context, NpgsqlDataSource db, string method, string path, string? body,
        AuditTarget? target, string? before, string responseText, DateTimeOffset startedAt)
    {
        var ct = context.RequestAborted;
        try
        {
            target ??= AuditTarget.Resolve(path, body);
            if (target is null) return;
            // A circle created with a schedule answers { circle: { id }, slots }, so the id is one level down.
            var id = target.Id ?? AuditRequestBody.TryReadGuid(responseText, "id") ?? AuditRequestBody.TryReadGuid(responseText, "circle.id");
            var after = await SnapshotOrNullAsync(db, id is null ? null : target with { Id = id }, path, "post", ct);
            var request = new AuditedRequest(path, method, context.Response.StatusCode, body, target, id, before, after,
                AuditActor.IdOf(context.User), AuditActor.DisplayNameOf(context.User), startedAt);
            await AuditRowEnricher.WriteAsync(db, request, ct);
        }
        catch (Exception ex)
        {
            // An audit failure is logged loudly but must not turn an operation that already committed into a false failure.
            logger.LogError(ex, "The operation succeeded but its detailed audit record could not be written for {Path}", path);
        }
    }

    private async Task<string?> SnapshotOrNullAsync(NpgsqlDataSource db, AuditTarget? target, string path, string when, CancellationToken ct)
    {
        if (target?.Id is not Guid id) return null;
        try { return await AuditSnapshotReader.ReadAsync(db, target.Table, id, ct); }
        catch (Exception ex)
        {
            logger.LogDebug(ex, "Could not capture {When}-change snapshot for {Path}", when, path);
            return null;
        }
    }
}
