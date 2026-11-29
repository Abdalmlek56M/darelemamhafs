using System.Text.RegularExpressions;

namespace Dar.Modules.Meet.LiveKit;

public sealed record GrantChange(string? Identity, string? Permission, bool? Allowed);

/// <summary>One host action on the shared room state; only the fields that are set change.</summary>
public sealed record RoomStateChange(
    RoomPin? Pin = null,
    bool? Unpin = null,
    bool? BoardOpen = null,
    string? DrawMode = null,
    string? AnnotateMode = null,
    string? Background = null,
    string? Pattern = null,
    bool? ChatLocked = null,
    GrantChange? Grant = null);

/// <summary>Validates and applies a change. Pure, so the rules are tested without a database.</summary>
public static partial class RoomStateRules
{
    [GeneratedRegex("^(white|dark|#[0-9a-fA-F]{6})$")]
    private static partial Regex BackgroundShape();

    private static readonly string[] Patterns = ["none", "grid", "dots"];

    /// <summary>Null when the change is acceptable, otherwise a message for the host.</summary>
    public static string? Validate(RoomStateChange change)
    {
        if (change.Pin is { } pin && (!Guid.TryParse(pin.Identity, out _) || pin.Kind is not ("person" or "screen")))
            return "التثبيت غير صحيح.";
        if (change.DrawMode is not null && !DrawModes.IsKnown(change.DrawMode)) return "وضع الرسم غير صحيح.";
        if (change.AnnotateMode is not null && !DrawModes.IsKnown(change.AnnotateMode)) return "وضع الرسم غير صحيح.";
        if (change.Background is not null && !BackgroundShape().IsMatch(change.Background)) return "لون الخلفية غير صحيح.";
        if (change.Pattern is not null && !Patterns.Contains(change.Pattern)) return "نمط الخلفية غير صحيح.";
        if (change.Grant is { } grant
            && (!Guid.TryParse(grant.Identity, out _) || grant.Permission is not ("draw" or "annotate" or "share" or "files")))
            return "الصلاحية غير صحيحة.";
        return null;
    }

    public static RoomState Apply(RoomState state, RoomStateChange change)
    {
        var board = state.Board with
        {
            Open = change.BoardOpen ?? state.Board.Open,
            Mode = change.DrawMode ?? state.Board.Mode,
            Background = change.Background ?? state.Board.Background,
            Pattern = change.Pattern ?? state.Board.Pattern,
        };
        var next = state with
        {
            Pin = change.Unpin == true ? null : change.Pin ?? state.Pin,
            Board = board,
            AnnotateMode = change.AnnotateMode ?? state.AnnotateMode,
            Chat = change.ChatLocked is { } locked ? state.Chat with { Locked = locked } : state.Chat,
            Grants = new Dictionary<string, SeatGrant>(state.Grants, StringComparer.Ordinal),
        };
        // Choosing a mode starts it afresh: earlier personal choices for that surface are dropped.
        if (change.DrawMode is not null) ForgetEach(next, grant => grant with { Draw = null });
        if (change.AnnotateMode is not null) ForgetEach(next, grant => grant with { Annotate = null });
        return change.Grant is { } personal ? ApplyGrant(next, personal) : next;
    }

    private static RoomState ApplyGrant(RoomState state, GrantChange change)
    {
        var identity = change.Identity!;
        // Naming one person while only the host may write switches the surface to "selected".
        if (change.Allowed == true && change.Permission == "draw" && state.Board.Mode == DrawModes.Host)
            state = state with { Board = state.Board with { Mode = DrawModes.Selected } };
        if (change.Allowed == true && change.Permission == "annotate" && state.AnnotateMode == DrawModes.Host)
            state = state with { AnnotateMode = DrawModes.Selected };

        var grant = state.GrantFor(identity);
        grant = change.Permission switch
        {
            "draw" => grant with { Draw = change.Allowed },
            "annotate" => grant with { Annotate = change.Allowed },
            "share" => grant with { Share = change.Allowed },
            _ => grant with { Files = change.Allowed },
        };
        Store(state, identity, grant);
        return state;
    }

    private static void ForgetEach(RoomState state, Func<SeatGrant, SeatGrant> forget)
    {
        foreach (var (identity, grant) in state.Grants.ToList()) Store(state, identity, forget(grant));
    }

    private static void Store(RoomState state, string identity, SeatGrant grant)
    {
        if (grant.IsEmpty) state.Grants.Remove(identity);
        else state.Grants[identity] = grant;
    }
}
