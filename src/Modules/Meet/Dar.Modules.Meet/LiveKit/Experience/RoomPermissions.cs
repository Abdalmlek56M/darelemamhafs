namespace Dar.Modules.Meet.LiveKit;

/// <summary>What one seat may do right now, given the host's room rules and personal grants.</summary>
public sealed record SeatPermissions(bool Draw, bool Annotate, bool Share, bool Files)
{
    public static readonly SeatPermissions Host = new(true, true, true, true);

    /// <summary>
    /// Guests join in "everyone" mode only when the host names them, never share their screen and
    /// never add files. In a children circle students never share their screen or add files.
    /// </summary>
    public static SeatPermissions Resolve(
        RoomState state, string identity, bool isHost, bool isGuest, bool isChildren, bool roomAllowsShare)
    {
        if (isHost) return Host;
        var grant = state.GrantFor(identity);
        var restricted = isGuest || isChildren;
        return new SeatPermissions(
            Surface(state.Board.Mode, grant.Draw, isGuest),
            Surface(state.AnnotateMode, grant.Annotate, isGuest),
            !isChildren && (isGuest ? grant.Share == true : (grant.Share ?? roomAllowsShare)),
            !restricted && grant.Files == true);
    }

    private static bool Surface(string mode, bool? grant, bool isGuest) => mode switch
    {
        DrawModes.Everyone => grant ?? !isGuest,
        DrawModes.Selected => grant == true,
        _ => false,
    };
}
