using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>
/// Whether an object carries everything needed to draw it. Anything incomplete or out of range
/// is refused before it is stored, because every participant's page will try to draw it.
/// </summary>
public static class BoardShapes
{
    /// <summary>The farthest from the board's origin that anything may be placed.</summary>
    public const double MaxCoordinate = 10_000_000;
    public const double MaxSize = 2_000;
    public const int MaxPathNumbers = 8_000;

    private static readonly string[] PathTools = ["pen", "highlighter", "eraser"];

    public static bool IsComplete(string type, JsonElement data) =>
        OptionalText(data, "group", 64) && type switch
        {
            "path" => OneOf(data, "tool", PathTools) && Stroke(data) && Points(data),
            "line" or "arrow" or "rect" or "ellipse" => Stroke(data) && Coordinates(data, "x1", "y1", "x2", "y2"),
            "text" => Colour(data) && Positive(data, "size", MaxSize) && Coordinates(data, "x", "y")
                && Text(data, "text", BoardRules.MaxTextLength),
            "image" => BoardRules.AssetOf(data) is not null && Coordinates(data, "x", "y")
                && Positive(data, "w", MaxCoordinate) && Positive(data, "h", MaxCoordinate),
            _ => false,
        };

    private static bool Stroke(JsonElement data) => Colour(data) && Positive(data, "width", MaxSize);

    private static bool Colour(JsonElement data) => Text(data, "color", 32);

    private static bool Points(JsonElement data) =>
        data.TryGetProperty("points", out var points) && points.ValueKind == JsonValueKind.Array
            && points.GetArrayLength() is >= 2 and <= MaxPathNumbers && points.GetArrayLength() % 2 == 0
            && points.EnumerateArray().All(IsCoordinate);

    private static bool Coordinates(JsonElement data, params string[] names) =>
        names.All(name => data.TryGetProperty(name, out var value) && IsCoordinate(value));

    private static bool IsCoordinate(JsonElement value) =>
        value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number)
            && Math.Abs(number) <= MaxCoordinate;

    private static bool Positive(JsonElement data, string name, double max) =>
        data.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number
            && value.TryGetDouble(out var number) && number > 0 && number <= max;

    private static bool Text(JsonElement data, string name, int max) =>
        data.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            && value.GetString() is { Length: > 0 } text && text.Length <= max;

    private static bool OptionalText(JsonElement data, string name, int max) =>
        !data.TryGetProperty(name, out _) || Text(data, name, max);

    private static bool OneOf(JsonElement data, string name, string[] allowed) =>
        data.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            && allowed.Contains(value.GetString());
}
