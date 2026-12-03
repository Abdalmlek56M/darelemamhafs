using System.Text.RegularExpressions;

namespace Dar.Modules.Identity.Features.Settings;

/// <summary>The "data:image/...;base64,..." text the browser sends for a logo or an avatar, and the same text built from stored bytes.</summary>
public static partial class ImageDataUrl
{
    [GeneratedRegex(@"^data:(image/png|image/jpeg|image/webp);base64,([A-Za-z0-9+/=]+)$", RegexOptions.IgnoreCase)]
    private static partial Regex Pattern();

    /// <summary>False when the text is not a PNG, JPEG or WebP data URL.</summary>
    public static bool TryMatch(string? text, out string contentType, out string base64)
    {
        var match = Pattern().Match(text ?? "");
        contentType = match.Success ? match.Groups[1].Value : "";
        base64 = match.Success ? match.Groups[2].Value : "";
        return match.Success;
    }

    public static string From(byte[] content, string contentType) => $"data:{contentType};base64,{Convert.ToBase64String(content)}";
}
