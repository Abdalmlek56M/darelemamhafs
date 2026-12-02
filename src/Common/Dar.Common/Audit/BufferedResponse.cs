using Microsoft.AspNetCore.Http;
namespace Dar.Common.Audit;

/// <summary>Runs the rest of the pipeline while keeping a copy of the answer, then sends the answer on unchanged.</summary>
internal static class BufferedResponse
{
    /// <summary>The answer text (empty when larger than 1 MB). A failure in the pipeline restores the stream and is rethrown.</summary>
    public static async Task<string> RunAsync(HttpContext context, RequestDelegate next)
    {
        var original = context.Response.Body;
        await using var captured = new MemoryStream();
        context.Response.Body = captured;
        try { await next(context); }
        finally { context.Response.Body = original; }

        var text = "";
        if (captured.Length <= AuditRequestBody.MaxResponseBytes)
        {
            captured.Position = 0;
            using var reader = new StreamReader(captured, leaveOpen: true);
            text = await reader.ReadToEndAsync(context.RequestAborted);
        }
        captured.Position = 0;
        await captured.CopyToAsync(original, context.RequestAborted);
        return text;
    }
}
