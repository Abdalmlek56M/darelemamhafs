using System.Security.Claims;
using Dar.Common.Permissions;

namespace Dar.Modules.Meet.LiveKit;

public sealed record EffectiveRoomSettings(
    string AccessMode,
    bool WaitingRoomEnabled,
    bool AllowStudentScreenshare,
    bool OnlyHostCanUnmute,
    bool GuestAccess);

public static class LiveKitRoomPolicy
{
    private static readonly string[] AdminHostPermissions =
    [
        "circles.edit",
        "attendance.edit",
        "users.manage",
        "meet.manage",
    ];

    public static EffectiveRoomSettings ResolveSettings(
        bool isChildrenCircle,
        string? requestedAccessMode,
        bool requestedWaitingRoom,
        bool requestedAllowStudentScreenshare,
        bool requestedGuestAccess = false)
    {
        if (isChildrenCircle)
        {
            // Child-circle safety policy: private only, waiting room forced on,
            // students cannot share screen, only teachers/supervisors can unmute students, no guests.
            return new EffectiveRoomSettings(
                AccessMode: "private",
                WaitingRoomEnabled: true,
                AllowStudentScreenshare: false,
                OnlyHostCanUnmute: true,
                GuestAccess: false);
        }

        // A room open to guests is necessarily open to signed-in accounts too.
        var normalizedMode = requestedGuestAccess
            || string.Equals(requestedAccessMode?.Trim(), "public", StringComparison.OrdinalIgnoreCase)
            ? "public"
            : "private";

        return new EffectiveRoomSettings(
            AccessMode: normalizedMode,
            WaitingRoomEnabled: requestedWaitingRoom,
            AllowStudentScreenshare: requestedAllowStudentScreenshare,
            OnlyHostCanUnmute: false,
            GuestAccess: requestedGuestAccess);
    }

    /// <summary>The administration, as opposed to the teacher or supervisor hosting a circle.</summary>
    public static bool IsAdminHost(ClaimsPrincipal principal) =>
        new[] { "circles.edit", "users.manage", "meet.manage" }.Any(code => principal.HasClaim("permission", code));

    public static bool IsSupervisor(ClaimsPrincipal principal) =>
        principal.FindAll("permission").Any(c => c.Value.StartsWith("supervisor.", StringComparison.Ordinal));

    /// <summary>
    /// The administration hosts every room and a teacher the rooms of their circle. A supervisor
    /// hosts only the circles inside <paramref name="supervised"/>; without it, none.
    /// </summary>
    public static bool IsHostUser(
        ClaimsPrincipal principal, Guid circleId, Guid? circleTeacherId, Guid? callerTeacherId,
        AccessScope? supervised)
    {
        if (AdminHostPermissions.Any(code => principal.HasClaim("permission", code)))
            return true;

        if (circleTeacherId.HasValue && callerTeacherId.HasValue && circleTeacherId.Value == callerTeacherId.Value)
            return true;

        return IsSupervisor(principal) && supervised?.AllowsCircle(circleId) == true;
    }

    /// <summary>
    /// A student's microphone is open to them unless the host muted them; in a children circle
    /// the host must also have allowed them to speak.
    /// </summary>
    public static bool CanUseMicrophone(bool isChildrenCircle, bool mutedByHost, bool speakAllowed) =>
        !mutedByHost && (!isChildrenCircle || speakAllowed);

    public static string[] ResolvePublishSources(
        bool isHost,
        bool isChildrenCircle,
        bool allowStudentScreenshare,
        bool mutedByHost,
        bool speakAllowed,
        bool isGuest = false,
        bool? shareGrant = null)
    {
        if (isHost)
            return ["camera", "microphone", "screen_share", "screen_share_audio"];

        var sources = new List<string>();
        if (!isChildrenCircle) sources.Add("camera");
        if (CanUseMicrophone(isChildrenCircle, mutedByHost, speakAllowed)) sources.Add("microphone");
        // The host's personal choice for this person overrides the room's rule.
        if (!isChildrenCircle && !isGuest && (shareGrant ?? allowStudentScreenshare))
            sources.AddRange(["screen_share", "screen_share_audio"]);
        return [.. sources];
    }

    public static string SuggestAttendanceStatus(int attendedSeconds) =>
        attendedSeconds >= 60 ? "present" : "absent";
}
