namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>What a meeting records: nothing, the voices, or the voices plus the shared screen.</summary>
public static class RecordingModes
{
    public const string None = "none";
    public const string Voice = "voice";
    public const string VoiceScreen = "voice_screen";

    public static bool IsKnown(string? mode) => mode is None or Voice or VoiceScreen;

    /// <summary>The mode written in its canonical form, or null when it is not one of the three.</summary>
    public static string? Normalize(string? mode) => mode?.Trim().ToLowerInvariant() switch
    {
        None => None,
        Voice => Voice,
        VoiceScreen or "voice+screen" or "voice-screen" => VoiceScreen,
        _ => null,
    };

    /// <summary>Higher means more is captured. Used to tell whether an acknowledgement still covers the room.</summary>
    public static int Rank(string? mode) => mode switch
    {
        Voice => 1,
        VoiceScreen => 2,
        _ => 0,
    };

    public static bool Records(string? mode) => Rank(mode) > 0;

    public static bool IsActivelyRecording(string? mode, bool paused) => Records(mode) && !paused;

    /// <summary>Canonical live recording state for UI indicators: off, recording, or paused.</summary>
    public static string StatusOf(string? mode, bool paused) =>
        !Records(mode) ? "off" : paused ? "paused" : "recording";

    public static string Label(string? mode) => mode switch
    {
        Voice => "تسجيل الصوت",
        VoiceScreen => "تسجيل الصوت والشاشة",
        _ => "بدون تسجيل",
    };
}

/// <summary>The LiveKit track sources the recorder knows about.</summary>
public static class TrackSources
{
    public const string Camera = "camera";
    public const string Microphone = "microphone";
    public const string ScreenShare = "screen_share";
    public const string ScreenShareAudio = "screen_share_audio";

    public static string KindOf(string source) => source == ScreenShare ? "video" : "audio";
}

/// <summary>
/// The rules that decide whether one published track is written to disk. Pure, so every rule is
/// tested without LiveKit or a database.
/// </summary>
public static class RecordingPlanner
{
    /// <summary>Whether the mode covers this kind of track at all. Cameras are never recorded.</summary>
    public static bool Covers(string? mode, string source) => source switch
    {
        TrackSources.Microphone => RecordingModes.Records(mode),
        TrackSources.ScreenShare or TrackSources.ScreenShareAudio => mode == RecordingModes.VoiceScreen,
        _ => false,
    };

    /// <summary>An acknowledgement covers the room while it is for the same or a wider recording.</summary>
    public static bool ConsentCovers(string? acknowledgedMode, string? roomMode) =>
        RecordingModes.Records(roomMode) && RecordingModes.Rank(acknowledgedMode) >= RecordingModes.Rank(roomMode);

    /// <summary>
    /// A host starts or accepts recording by choosing it, so only everyone else has to acknowledge
    /// the notice before their own tracks are written.
    /// </summary>
    public static bool ShouldRecord(string? roomMode, string source, bool isHost, string? acknowledgedMode) =>
        Covers(roomMode, source) && (isHost || ConsentCovers(acknowledgedMode, roomMode));

    /// <summary>
    /// Who may choose the mode: the administration, or a supervisor of the circle. A teacher sees the
    /// indicator but does not decide whether their class is recorded.
    /// </summary>
    public static bool MayConfigure(System.Security.Claims.ClaimsPrincipal principal) =>
        LiveKitRoomPolicy.IsAdminHost(principal) || LiveKitRoomPolicy.IsSupervisor(principal);

    /// <summary>
    /// Inside a running room, any verified host (admin, circle supervisor, or circle teacher hosting
    /// the class) may start, pause, resume or stop recording for the room.
    /// </summary>
    public static bool MayControlLive(bool isHost) => isHost;
}
