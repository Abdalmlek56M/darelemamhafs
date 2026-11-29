using System.Text.Json;
using System.Text.RegularExpressions;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>What the board accepts. Pure, so the limits are tested without a database.</summary>
public static partial class BoardRules
{
    public const string BoardLayer = "board";
    public const int MaxOpsPerRequest = 200;
    public const int MaxObjectBytes = 60_000;
    public const int MaxObjectsPerRoom = 4_000;
    public const int MaxTextLength = 1_000;

    private static readonly string[] Types = ["path", "text", "line", "arrow", "rect", "ellipse", "image"];

    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$")]
    private static partial Regex Identifier();

    [GeneratedRegex("^(board|screen:[A-Za-z0-9_-]{1,64})$")]
    private static partial Regex LayerShape();

    /// <summary>Null when the whole batch is well formed, otherwise a message for the writer.</summary>
    public static string? Validate(IReadOnlyList<BoardOperation>? ops)
    {
        if (ops is not { Count: > 0 and <= MaxOpsPerRequest }) return "عدد التعديلات غير مقبول.";
        return ops.Select(Problem).FirstOrDefault(problem => problem is not null);
    }

    public static bool IsLayer(string layer) => LayerShape().IsMatch(layer);

    public static string? TypeOf(JsonElement data) =>
        data.ValueKind == JsonValueKind.Object && data.TryGetProperty("type", out var type)
            && type.ValueKind == JsonValueKind.String ? type.GetString() : null;

    public static Guid? AssetOf(JsonElement data) =>
        data.TryGetProperty("assetId", out var asset) && asset.ValueKind == JsonValueKind.String
            && Guid.TryParse(asset.GetString(), out var id) ? id : null;

    /// <summary>A layer needs its own permission: the whiteboard, or drawing over a shared screen.</summary>
    public static bool MayWrite(SeatPermissions permissions, string layer) =>
        layer == BoardLayer ? permissions.Draw : permissions.Annotate;

    private static string? Problem(BoardOperation op)
    {
        if (op.Id is null || !Identifier().IsMatch(op.Id)) return "معرف العنصر غير صحيح.";
        if (op.Op == "delete") return null;
        if (op.Op != "put" || op.Layer is null || !IsLayer(op.Layer) || op.Data is not { } data)
            return "التعديل غير صحيح.";
        var type = TypeOf(data);
        if (type is null || !Types.Contains(type)) return "نوع العنصر غير مدعوم.";
        if (data.GetRawText().Length > MaxObjectBytes) return "العنصر أكبر من المسموح.";
        if (type == "image" && AssetOf(data) is null) return "الصورة غير موجودة.";
        if (data.TryGetProperty("text", out var text) && text.ToString().Length > MaxTextLength) return "النص أطول من المسموح.";
        return null;
    }
}
