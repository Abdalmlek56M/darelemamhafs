using System.Text.Json;
using Dar.Common.Assistant;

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

    private static bool IsAdmin(HttpContext http, out string name)
    {
        name = http.User.FindFirst("display_name")?.Value ?? http.User.Identity?.Name ?? "";
        return AssistantTier.Of(http.User) == "admin";
    }

    private static IResult Forbidden() =>
        Results.Json(new { message = "قائمة الموافقات متاحة للإدارة فقط." }, statusCode: StatusCodes.Status403Forbidden);

    private static Task<IResult> ListAsync(HttpContext http, IConfiguration config, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return Task.FromResult(AssistantEndpoints.NotConfigured());
        if (!IsAdmin(http, out var name)) return Task.FromResult(Forbidden());
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" } });
        return AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions", body, TimeSpan.FromSeconds(20), clients, ct);
    }

    private static Task<IResult> EditAsync(AssistantActionEditRequest request, HttpContext http, IConfiguration config, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return Task.FromResult(AssistantEndpoints.NotConfigured());
        if (!IsAdmin(http, out var name)) return Task.FromResult(Forbidden());
        if (string.IsNullOrWhiteSpace(request.Id) || string.IsNullOrWhiteSpace(request.Text))
            return Task.FromResult(Results.BadRequest(new { message = "البيانات غير مكتملة." }));
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" }, id = request.Id.Trim(), text = request.Text.Trim() });
        return AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions/edit", body, TimeSpan.FromSeconds(20), clients, ct);
    }

    private static Task<IResult> CancelAsync(AssistantActionIdRequest request, HttpContext http, IConfiguration config, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return Task.FromResult(AssistantEndpoints.NotConfigured());
        if (!IsAdmin(http, out var name)) return Task.FromResult(Forbidden());
        if (string.IsNullOrWhiteSpace(request.Id)) return Task.FromResult(Results.BadRequest(new { message = "المعرّف مطلوب." }));
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" }, id = request.Id.Trim() });
        return AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions/cancel", body, TimeSpan.FromSeconds(20), clients, ct);
    }

    private static Task<IResult> ConfirmAsync(AssistantActionIdRequest request, HttpContext http, IConfiguration config, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return Task.FromResult(AssistantEndpoints.NotConfigured());
        if (!IsAdmin(http, out var name)) return Task.FromResult(Forbidden());
        if (string.IsNullOrWhiteSpace(request.Id)) return Task.FromResult(Results.BadRequest(new { message = "المعرّف مطلوب." }));
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" }, id = request.Id.Trim() });
        return AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions/confirm", body, TimeSpan.FromSeconds(30), clients, ct);
    }

    private static Task<IResult> HistoryAsync(AssistantActionIdRequest request, HttpContext http, IConfiguration config, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!AssistantEndpoints.TryResolveConfig(config, out var root, out var secret)) return Task.FromResult(AssistantEndpoints.NotConfigured());
        if (!IsAdmin(http, out var name)) return Task.FromResult(Forbidden());
        if (string.IsNullOrWhiteSpace(request.Id)) return Task.FromResult(Results.BadRequest(new { message = "المعرّف مطلوب." }));
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier = "admin" }, id = request.Id.Trim() });
        return AssistantEndpoints.ForwardAsync(root, secret, "/embed/actions/history", body, TimeSpan.FromSeconds(20), clients, ct);
    }
}
