using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>Who is shown large to everyone: a person, or the screen they share.</summary>
public sealed record RoomPin(string Identity, string Kind);

public sealed record BoardSettings(
    bool Open = false,
    string Mode = DrawModes.Host,
    string Background = "white",
    string Pattern = "none");

public sealed record ChatState(bool Locked = false, DateTimeOffset? ClearedAt = null, string? ClearedBy = null);

/// <summary>The host's choice for one person; null means "follow the room's rule".</summary>
public sealed record SeatGrant(bool? Draw = null, bool? Annotate = null, bool? Share = null, bool? Files = null)
{
    public bool IsEmpty => Draw is null && Annotate is null && Share is null && Files is null;
}

/// <summary>Who may write on a surface: only the host, everyone, or the people the host picks.</summary>
public static class DrawModes
{
    public const string Host = "host";
    public const string Everyone = "everyone";
    public const string Selected = "selected";

    public static bool IsKnown(string? mode) => mode is Host or Everyone or Selected;
}

/// <summary>What the host decided for everyone in the room. Only the server writes it.</summary>
public sealed record RoomState
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public RoomPin? Pin { get; init; }
    public BoardSettings Board { get; init; } = new();
    public string AnnotateMode { get; init; } = DrawModes.Host;
    public ChatState Chat { get; init; } = new();
    /// <summary>What this meeting records (none, voice, voice_screen); everyone sees it as the recording indicator.</summary>
    public string Recording { get; init; } = "none";
    /// <summary>True while the host temporarily paused recording without closing the session's recording.</summary>
    public bool RecordingPaused { get; init; }
    public Dictionary<string, SeatGrant> Grants { get; init; } = new(StringComparer.Ordinal);

    public SeatGrant GrantFor(string identity) => Grants.GetValueOrDefault(identity) ?? new SeatGrant();

    public static RoomState Parse(string? json) =>
        string.IsNullOrWhiteSpace(json) ? new RoomState() : JsonSerializer.Deserialize<RoomState>(json, Json) ?? new RoomState();

    public string Serialize() => JsonSerializer.Serialize(this, Json);
}

public sealed record VersionedRoomState(long Version, RoomState State, long BoardRev);
