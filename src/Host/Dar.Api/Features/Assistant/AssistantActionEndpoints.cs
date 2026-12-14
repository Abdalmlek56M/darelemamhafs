using System.Text.Json;
using Dar.Common.Assistant;
using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Api.Features.Assistant;

public sealed record AssistantActionIdRequest(string? Id);
public sealed record AssistantActionEditRequest(string? Id, string? Text);

/// <summary>Admin-only approval queue and confirmed action forwarding (checkpoint 039 / DAR-EMBED.md).</summary>
public static class AssistantActionEndpoints
{
    public static IEndpointRouteBuilder MapAssistantActionEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/v1/assistant/actions", ListAsync).RequireAuthorization().RequireRateLimiting("assistant").WithTags("assistant");
        app.MapPost("/api/v1/assistant/actions/edit", EditAsync).RequireAuthorization().RequireRateLimiting("assistant").WithTags("assistant");
        app.MapPost("/api/v1/assistant/actions/cancel", CancelAsync).RequireAuthorization().RequireRateLimiting("assistant").WithTags("assistant");
        app.MapPost("/api/v1/assistant/actions/confirm", ConfirmAsync).RequireAuthorization().RequireRateLimiting("assistant").WithTags("assistant");
        app.MapPost("/api/v1/assistant/actions/history", HistoryAsync).RequireAuthorization().RequireRateLimiting("assistant").WithTags("assistant");
        return app;
    }

    private static async Task<(bool Ok, string Name)> IsUnscopedAdminAsync(HttpContext http, NpgsqlDataSource db, CancellationToken ct)
    {
        var name = http.User.FindFirst("display_name")?.Value ?? http.User.Identity?.Name ?? "";
        if (AssistantTier.Of(http.User) != "admin") return (false, name);
        await using var conn = await db.OpenConnectionAsync(ct);
        var scope = await ScopeLoader.LoadAsync(conn, http.User, ct);
        return (scope.All, name);
    }

    private static IResult Forbidden() =>
        Results.Json(new { message = "قائمة الموافقات متاحة للإدارة فقط." }, statusCode: StatusCodes.Status403Forbidden);

    private static async Task<IResult> ListAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return AssistantEndpoints.NotConfigured();
        var (ok, name) = await IsUnscopedAdminAsync(http, db, ct);
        if (!ok) return Forbidden();
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" } });
        return await AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions", body, TimeSpan.FromSeconds(20), clients, ct);
    }

    private static async Task<IResult> EditAsync(AssistantActionEditRequest request, HttpContext http, IConfiguration config, NpgsqlDataSource db, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return AssistantEndpoints.NotConfigured();
        var (ok, name) = await IsUnscopedAdminAsync(http, db, ct);
        if (!ok) return Forbidden();
        if (string.IsNullOrWhiteSpace(request.Id) || string.IsNullOrWhiteSpace(request.Text))
            return Results.BadRequest(new { message = "البيانات غير مكتملة." });
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" }, id = request.Id.Trim(), text = request.Text.Trim() });
        return await AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions/edit", body, TimeSpan.FromSeconds(20), clients, ct);
    }

    private static async Task<IResult> CancelAsync(AssistantActionIdRequest request, HttpContext http, IConfiguration config, NpgsqlDataSource db, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return AssistantEndpoints.NotConfigured();
        var (ok, name) = await IsUnscopedAdminAsync(http, db, ct);
        if (!ok) return Forbidden();
        if (string.IsNullOrWhiteSpace(request.Id)) return Results.BadRequest(new { message = "المعرّف مطلوب." });
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" }, id = request.Id.Trim() });
        return await AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions/cancel", body, TimeSpan.FromSeconds(20), clients, ct);
    }

    private static async Task<IResult> ConfirmAsync(AssistantActionIdRequest request, HttpContext http, IConfiguration config, NpgsqlDataSource db, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return AssistantEndpoints.NotConfigured();
        var (ok, name) = await IsUnscopedAdminAsync(http, db, ct);
        if (!ok) return Forbidden();
        if (string.IsNullOrWhiteSpace(request.Id)) return Results.BadRequest(new { message = "المعرّف مطلوب." });
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" }, id = request.Id.Trim() });
        return await AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions/confirm", body, TimeSpan.FromSeconds(30), clients, ct);
    }

    private static async Task<IResult> HistoryAsync(AssistantActionIdRequest request, HttpContext http, IConfiguration config, NpgsqlDataSource db, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return AssistantEndpoints.NotConfigured();
        var (ok, name) = await IsUnscopedAdminAsync(http, db, ct);
        if (!ok) return Forbidden();
        if (string.IsNullOrWhiteSpace(request.Id)) return Results.BadRequest(new { message = "المعرّف مطلوب." });
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" }, id = request.Id.Trim() });
        return await AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions/history", body, TimeSpan.FromSeconds(20), clients, ct);
    }
}
