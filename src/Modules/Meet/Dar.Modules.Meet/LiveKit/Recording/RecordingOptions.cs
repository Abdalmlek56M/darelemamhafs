namespace Dar.Modules.Meet.LiveKit.Recording;

/// <summary>
/// Recording settings (configuration section "Recording", environment keys Recording__*).
/// Recording is off until <see cref="Enabled"/> is set: with it off no track is ever written,
/// whatever mode a room has.
/// </summary>
public sealed class RecordingOptions
{
    public const string SectionName = "Recording";
    public const string EgressApiTrack = "track";
    public const string EgressApiStart = "start";

    public bool Enabled { get; set; }

    /// <summary>The mode of a new room when its circle has no choice of its own: none, voice or voice_screen.</summary>
    public string DefaultMode { get; set; } = RecordingModes.None;

    /// <summary>Where Egress writes raw track files as the Egress container sees it.</summary>
    public string EgressRoot { get; set; } = "/out";

    /// <summary>Where the merged files live on the host running Dar.Api (used to play and download them).</summary>
    public string FinalRoot { get; set; } = "/var/lib/dar-recordings/final";

    /// <summary>Raw track directory on this host; only used to check free space before starting.</summary>
    public string RawRoot { get; set; } = "/var/lib/dar-recordings/raw";

    /// <summary>"track" uses StartTrackEgress (deprecated but stable); "start" uses StartEgress with a passthrough media source.</summary>
    public string EgressApi { get; set; } = EgressApiTrack;

    /// <summary>No new track starts while this many are active, so a runaway room cannot exhaust the host.</summary>
    public int MaxActiveTracks { get; set; } = 12;

    /// <summary>No new track starts when the raw directory has less free space than this (0 disables the check).</summary>
    public int MinFreeDiskGb { get; set; } = 5;

    /// <summary>How often a failed start is tried again for the same track.</summary>
    public int MaxStartAttempts { get; set; } = 3;

    /// <summary>A merge that failed this many times stays failed until someone looks at it.</summary>
    public int MaxMergeAttempts { get; set; } = 3;

    /// <summary>Merged recordings expire this many days after the meeting; 0 keeps them until someone deletes them.</summary>
    public int RetentionDays { get; set; }

    public string EffectiveDefaultMode => RecordingModes.Normalize(DefaultMode) ?? RecordingModes.None;
}
