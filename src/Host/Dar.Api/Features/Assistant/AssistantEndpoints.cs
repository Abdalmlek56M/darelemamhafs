using System.Text;
using System.Text.Json;
using Dar.Common.Assistant;
using Dar.Modules.Attendance.Persistence;
using Dar.Modules.Finance.Persistence;

namespace Dar.Api.Features.Assistant;

public sealed record AssistantAskRequest(string? Question, AssistantTurn[]? History);
public sealed record AssistantTurn(string? From, string? Text);

/// <summary>ADR-0011: the browser asks Dar.Api, Dar.Api signs and forwards to the school assistant. The assistant answers
/// read-only; its secret and address stay on the server. Disabled (503) until Assistant:BaseUrl and a 32+ char Assistant:Secret exist.</summary>
public static class AssistantEndpoints
{
    public static IEndpointRouteBuilder MapAssistantEndpoints(this IEndpointRouteBuilder app)
    {
        // Administrators only for now (the same gate as other system tools); widen deliberately later.
        app.MapPost("/api/v1/assistant/ask", AskAsync).RequireAuthorization("settings.manage").WithTags("assistant");
        return app;
    }

    private static async Task<IResult> AskAsync(AssistantAskRequest request, HttpContext http, IConfiguration config,
        IHttpClientFactory clients, StudentAttendanceReadRepository attendance, CollectionsRepository collections, CancellationToken ct)
    {
        var baseUrl = config["Assistant:BaseUrl"];
        var secret = config["Assistant:Secret"];
        if (string.IsNullOrWhiteSpace(baseUrl) || secret is null || secret.Length < AssistantSigner.MinSecretLength
            || !Uri.TryCreate(baseUrl, UriKind.Absolute, out var root) || root.Scheme != Uri.UriSchemeHttps)
            return Results.Json(new { message = "المساعد غير مفعّل على هذا الخادم." }, statusCode: StatusCodes.Status503ServiceUnavailable);

        var question = request.Question?.Trim();
        if (string.IsNullOrEmpty(question) || question.Length > 2000)
            return Results.BadRequest(new { message = "اكتب سؤالًا لا يزيد عن 2000 حرف." });

        var name = http.User.FindFirst("display_name")?.Value ?? http.User.Identity?.Name ?? "";
        var history = (request.History ?? []).TakeLast(6).Select(t => new { from = t.From == "assistant" ? "assistant" : "user", text = (t.Text ?? "")[..Math.Min((t.Text ?? "").Length, 1500)] });
        // Signed with the rest of the body: only "admin" lets the assistant read school-wide data with its service account.
        var tier = http.User.HasClaim("permission", "settings.manage") ? "admin" : "member";
        var context = await AssistantContext.BuildAsync(http.User, attendance, collections, ct);
        var body = JsonSerializer.SerializeToUtf8Bytes(new { user = new { name, tier }, question, history, context });

        const string path = "/embed/ask";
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
            client.Timeout = TimeSpan.FromSeconds(90);
            using var response = await client.SendAsync(message, ct);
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
