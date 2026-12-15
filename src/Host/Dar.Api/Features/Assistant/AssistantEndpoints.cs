using Microsoft.AspNetCore.Mvc;
using System.Text;
using System.Text.Json;
using Dar.Common.Assistant;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Persistence;
using Dar.Modules.Finance.Persistence;
using Npgsql;

namespace Dar.Api.Features.Assistant;

public sealed record AssistantAttachment(string? Kind, string? Name, string? Data);
public sealed record AssistantAskRequest(string? Question, AssistantTurn[]? History, string? Surface, string? Starter = null, AssistantAttachment[]? Attachments = null);
public sealed record AssistantTurn(string? From, string? Text);
public sealed record AssistantTranscribeRequest(string? Audio, bool? Interim);

/// <summary>ADR-0011: the browser asks Dar.Api, Dar.Api signs and forwards to the school assistant. The assistant answers
/// read-only; its secret and address stay on the server. Disabled (503) until Assistant:BaseUrl and a 32+ char Assistant:Secret exist.</summary>
public static class AssistantEndpoints
{
    public static IEndpointRouteBuilder MapAssistantEndpoints(this IEndpointRouteBuilder app)
    {
        // Open to everyone, but WHAT the assistant may say is decided here from the real session (see AssistantTier), never from the request.
        // Visitors get a small per-IP allowance (policy "assistant"); the assistant also keeps a separate small daily budget for them.
        app.MapPost("/api/v1/assistant/ask", AskAsync)
            .AllowAnonymous()
            .RequireRateLimiting("assistant")
            .WithMetadata(new RequestSizeLimitAttribute(10 * 1024 * 1024))
            .WithTags("assistant");
        app.MapPost("/api/v1/assistant/transcribe", TranscribeAsync).AllowAnonymous().RequireRateLimiting("assistant").WithTags("assistant");
        app.MapGet("/api/v1/assistant/starters", StartersAsync).AllowAnonymous().RequireRateLimiting("assistant").WithTags("assistant");
        app.MapAssistantActionEndpoints();
        app.MapAssistantServiceEndpoints();
        return app;
    }

    // One visitor address may ask 25 questions and send 15 voice phrases (plus 200 live previews) per Cairo day, so a single address
    // can never use up the assistant's shared public allowance. Signed-in users are not counted here (they have their own per-minute limit).
    private static readonly DailyCap VisitorAsks = new(25), VisitorVoice = new(15), VisitorPreviews = new(200);
    private static string Visitor(HttpContext http) => http.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    private static IResult DailyLimit() =>
        Results.Json(new { message = "وصلت للحد اليومي للأسئلة. جرّب بكرة، أو تواصل مع الإدارة مباشرة." }, statusCode: StatusCodes.Status429TooManyRequests);

    private static readonly string[] Surfaces = ["home", "login", "portal", "teacher", "supervisor", "admin"];

    internal static bool TryResolveConfig(IConfiguration config, out Uri root, out string secret)
    {
        var baseUrl = config["Assistant:BaseUrl"];
        secret = config["Assistant:Secret"] ?? "";
        if (string.IsNullOrWhiteSpace(baseUrl) || secret.Length < AssistantSigner.MinSecretLength
            || !Uri.TryCreate(baseUrl, UriKind.Absolute, out root!) || root.Scheme != Uri.UriSchemeHttps)
        {
            root = null!;
            return false;
        }
        return true;
    }

    internal static IResult NotConfigured() =>
        Results.Json(new { message = "المساعد غير مفعّل على هذا الخادم." }, statusCode: StatusCodes.Status503ServiceUnavailable);

    private static async Task<string> ResolveTierAsync(HttpContext http, NpgsqlDataSource db, CancellationToken ct)
    {
        var tier = AssistantTier.Of(http.User);
        if (tier != "admin") return tier;
        await using var conn = await db.OpenConnectionAsync(ct);
        var scope = await ScopeLoader.LoadAsync(conn, http.User, ct);
        return scope.All ? "admin" : "supervisor";
    }

    private static async Task<IResult> StartersAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, IHttpClientFactory clients, CancellationToken ct)
    {
        if (!TryResolveConfig(config, out var root, out var secret)) return NotConfigured();
        var tier = await ResolveTierAsync(http, db, ct);
        var name = tier == "public" ? "" : http.User.FindFirst("display_name")?.Value ?? http.User.Identity?.Name ?? "";
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier } });
        return await ForwardAsync(root, secret, "/embed/starters", body, TimeSpan.FromSeconds(15), clients, ct);
    }

    private static async Task<IResult> AskAsync(AssistantAskRequest request, HttpContext http, IConfiguration config, NpgsqlDataSource db,
        IHttpClientFactory clients, StudentAttendanceReadRepository attendance, CollectionsRepository collections, CancellationToken ct)
    {
        if (!TryResolveConfig(config, out var root, out var secret)) return NotConfigured();

        var tier = await ResolveTierAsync(http, db, ct);
        var maxQuestion = tier == "public" ? 600 : 2000;
        var question = request.Question?.Trim() ?? "";
        var starter = string.IsNullOrWhiteSpace(request.Starter) ? null : request.Starter.Trim();
        var attachments = tier == "public"
            ? null
            : (request.Attachments ?? [])
                .Where(a => a is not null && !string.IsNullOrWhiteSpace(a.Data) && a.Data.Length <= 8_200_000)
                .Take(3)
                .Select(a => new { kind = a.Kind == "file" ? "file" : "image", name = (a.Name ?? "file")[..Math.Min((a.Name ?? "file").Length, 120)], data = a.Data })
                .ToArray();
        var hasAttachments = attachments is { Length: > 0 };
        if ((string.IsNullOrEmpty(question) && starter is null && !hasAttachments) || question.Length > maxQuestion)
            return Results.BadRequest(new { message = $"اكتب سؤالًا لا يزيد عن {maxQuestion} حرف." });
        if (tier == "public" && !VisitorAsks.Allow(Visitor(http), DateTimeOffset.UtcNow)) return DailyLimit();
        var surface = Surfaces.Contains(request.Surface) ? request.Surface : null;

        var userId = tier == "public" ? "" : http.User.FindFirst(global::System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? "";
        var name = http.User.FindFirst("display_name")?.Value ?? http.User.Identity?.Name ?? "";
        var history = (request.History ?? []).TakeLast(6).Select(t => new { from = t.From == "assistant" ? "assistant" : "user", text = (t.Text ?? "")[..Math.Min((t.Text ?? "").Length, 1500)] });
        // Signed with the rest of the body: only "admin" lets the assistant read school-wide data with its service account,
        // and a visitor never carries a name or any school data.
        object? context = tier == "public" ? null : await AssistantContext.BuildAsync(http.User, tier, db, attendance, collections, ct);
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { id = userId, name = tier == "public" ? "" : name, tier }, surface, question, starter, attachments, history, context });

        return await ForwardAsync(root, secret, "/embed/ask", body, TimeSpan.FromSeconds(90), clients, ct);
    }

    /// <summary>Voice typing for browsers without built-in speech recognition: a short WAV phrase goes to the assistant, text comes back.</summary>
    private static async Task<IResult> TranscribeAsync(AssistantTranscribeRequest request, HttpContext http, IConfiguration config,
        IHttpClientFactory clients, CancellationToken ct)
    {
        if (!TryResolveConfig(config, out var root, out var secret)) return NotConfigured();
        // Base64 of at most ~2.4 MB of audio (the assistant enforces the exact limit and the WAV header).
        if (string.IsNullOrEmpty(request.Audio) || request.Audio.Length > 3_400_000)
            return Results.BadRequest(new { message = "التسجيل غير صالح." });
        var tier = AssistantTier.Of(http.User);
        if (tier == "public" && !(request.Interim == true ? VisitorPreviews : VisitorVoice).Allow(Visitor(http), DateTimeOffset.UtcNow)) return DailyLimit();
        var name = tier == "public" ? "" : http.User.FindFirst("display_name")?.Value ?? http.User.Identity?.Name ?? "";
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier }, audio = request.Audio, interim = request.Interim == true });
        return await ForwardAsync(root, secret, "/embed/transcribe", body, TimeSpan.FromSeconds(60), clients, ct);
    }

    internal static async Task<IResult> ForwardAsync(Uri root, string secret, string path, byte[] body, TimeSpan timeout, IHttpClientFactory clients, CancellationToken ct)
    {
        var ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(global::System.Globalization.CultureInfo.InvariantCulture);
        var nonce = AssistantSigner.NewNonce();
        using var message = new HttpRequestMessage(HttpMethod.Post, new Uri(root, path)) { Content = new ByteArrayContent(body) };
        message.Content.Headers.ContentType = new("application/json") { CharSet = "utf-8" };
        message.Headers.Add("X-Dar-Ts", ts);
        message.Headers.Add("X-Dar-Nonce", nonce);
        message.Headers.Add("X-Dar-Sig", AssistantSigner.Sign(secret, ts, nonce, "POST", path, body));

        try
        {
            using var client = clients.CreateClient("assistant");
            client.Timeout = timeout;
            using var response = await client.SendAsync(message, ct);
            var status = (int)response.StatusCode;
            // Limits the person can act on keep their meaning; anything else is "not available right now".
            if (status is 400 or 429 or 503)
                return Results.Json(new { message = status == 429 ? "المساعد وصل للحد المسموح النهارده. جرّب بعدين أو تواصل مع الإدارة." : "تعذّر تنفيذ الطلب." }, statusCode: status);
            if (!response.IsSuccessStatusCode)
                return Results.Json(new { message = "المساعد مش متاح دلوقتي، جرّب بعد شوية." }, statusCode: StatusCodes.Status502BadGateway);
            var text = await response.Content.ReadAsStringAsync(ct);
            return Results.Content(text, "application/json", Encoding.UTF8);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            return Results.Json(new { message = "المساعد مش متاح دلوقتي، جرّب بعد شوية." }, statusCode: StatusCodes.Status502BadGateway);
        }
    }
}
