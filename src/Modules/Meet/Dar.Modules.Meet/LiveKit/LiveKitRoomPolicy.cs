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

    /// <summary>True when the user has any host-level permission that requires scope evaluation.</summary>
    public static bool HasScopedHostPermission(ClaimsPrincipal principal) =>
        IsSupervisor(principal) || AdminHostPermissions.Any(code => principal.HasClaim("permission", code));

    /// <summary>
    /// Full administrators (users.manage) host every room; scoped admin/supervisor staff host only circles
    /// inside <paramref name="supervised"/>; a teacher hosts the rooms of their own circle.
    /// </summary>
    public static bool IsHostUser(
        ClaimsPrincipal principal, Guid circleId, Guid? circleTeacherId, Guid? callerTeacherId,
        AccessScope? supervised)
    {
        if (principal.HasClaim("permission", "users.manage"))
            return true;

        if (circleTeacherId.HasValue && callerTeacherId.HasValue && circleTeacherId.Value == callerTeacherId.Value)
            return true;

        if (HasScopedHostPermission(principal))
            return supervised?.AllowsCircle(circleId) == true;

        return false;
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
        // Guests are kept separate from the room-wide student screenshare toggle;
        // the host can explicitly grant screen share to a specific guest on non-children circles.
        var mayShare = !isChildrenCircle && (isGuest ? shareGrant == true : (shareGrant ?? allowStudentScreenshare));
        if (mayShare)
            sources.AddRange(["screen_share", "screen_share_audio"]);
        return [.. sources];
    }

    public static string SuggestAttendanceStatus(int attendedSeconds) =>
        attendedSeconds >= 60 ? "present" : "absent";
}
