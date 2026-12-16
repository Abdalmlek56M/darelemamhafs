using System.Security.Claims;
using System.Text.RegularExpressions;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Academic.Features.CircleHub;

public sealed record CircleAccessContext(
    Guid UserId,
    string DisplayName,
    string RoleLabel,
    bool IsAdmin,
    bool HasAccess,
    bool CanModerate,
    bool CanApproveRequests);

/// <summary>
/// Central authorization guard for Circle Hub, Invites, Join Requests, Chat, and Content.
/// Enforces strict membership, supervisor scope, teacher assignment, and explicit approval permissions (zero IDOR).
/// </summary>
public sealed class CircleAccessGuard(NpgsqlDataSource db)
{
    public const long MaxAttachmentBytes = 15L * 1024L * 1024L;

    public static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".png", ".jpg", ".jpeg", ".webp",
        ".mp3", ".m4a", ".wav", ".ogg", ".webm",
        ".doc", ".docx", ".txt"
    };

    public static readonly HashSet<string> AllowedPostKinds = new(StringComparer.OrdinalIgnoreCase)
    {
        "announcement", "lesson", "assignment", "resource"
    };

    private static readonly Regex SafeFileChars = new(@"[^A-Za-z0-9\u0600-\u06FF._\-\s]", RegexOptions.Compiled);

    public static Guid? TryUserId(ClaimsPrincipal? principal)
    {
        var raw = principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(raw, out var id) ? id : null;
    }

    public static string DisplayNameOf(ClaimsPrincipal principal) =>
        principal.FindFirstValue("display_name")
        ?? principal.FindFirstValue(ClaimTypes.Name)
        ?? "مستخدم";

    public static bool HasPerm(ClaimsPrincipal principal, string code) =>
        principal.HasClaim("permission", code);

    public static bool IsAdmin(ClaimsPrincipal principal) =>
        HasPerm(principal, "users.manage");

    public static string ResolveRoleLabel(ClaimsPrincipal principal)
    {
        if (IsAdmin(principal)) return SystemRoles.Admin;
        if (HasPerm(principal, "supervisor.portal")) return SystemRoles.Supervisor;
        if (HasPerm(principal, "teacher.portal")) return SystemRoles.Teacher;
        if (HasPerm(principal, "guardian.portal")) return SystemRoles.Guardian;
        return SystemRoles.Student;
    }

    public static bool IsSafeHttpUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return true;
        if (url.Length > 500) return false;
        return Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri)
               && (uri.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase)
                   || uri.Scheme.Equals("http", StringComparison.OrdinalIgnoreCase));
    }

    public static string SanitizeFileName(string rawName)
    {
        var baseName = Path.GetFileName(rawName ?? "file").Trim();
        var cleaned = SafeFileChars.Replace(baseName, "_");
        if (cleaned.Length == 0) cleaned = "attachment";
        return cleaned.Length > 180 ? cleaned[..180] : cleaned;
    }

    public async Task<CircleAccessContext> ResolveAsync(Guid circleId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var userId = TryUserId(principal) ?? throw AppException.Unauthorized("سجّل الدخول أولًا.");
        var displayName = DisplayNameOf(principal);
        var roleLabel = ResolveRoleLabel(principal);
        var isAdmin = IsAdmin(principal);

        if (isAdmin)
        {
            return new CircleAccessContext(userId, displayName, roleLabel, true, true, true, true);
        }

        await using var conn = await db.OpenConnectionAsync(ct);

        // Verify circle exists and read its teacher_id.
        Guid? circleTeacherId = null;
        await using (var cCmd = new NpgsqlCommand("SELECT teacher_id FROM circles WHERE id = @cid AND is_trashed = FALSE;", conn))
        {
            cCmd.Parameters.AddWithValue("cid", circleId);
            await using var cr = await cCmd.ExecuteReaderAsync(ct);
            if (!await cr.ReadAsync(ct))
                throw AppException.NotFound("الحلقة غير موجودة.");
            circleTeacherId = cr.IsDBNull(0) ? null : cr.GetGuid(0);
        }

        var isTeacherOfCircle = false;
        var teacherClaim = principal.FindFirstValue("teacher_id");
        if (Guid.TryParse(teacherClaim, out var userTeacherId) && circleTeacherId == userTeacherId)
        {
            isTeacherOfCircle = true;
        }

        var isSupervisorInScope = false;
        if (HasPerm(principal, "circles.edit")
            || HasPerm(principal, "dashboard.read")
            || HasPerm(principal, "supervisor.circles.read")
            || HasPerm(principal, "supervisor.portal")
            || HasPerm(principal, "circles.requests.approve"))
        {
            isSupervisorInScope = await IsCircleWithinUserScopeAsync(conn, userId, circleId, circleTeacherId, ct);
        }

        var canModerate = isTeacherOfCircle
            || (isSupervisorInScope && (
                HasPerm(principal, "circles.edit")
                || HasPerm(principal, "supervisor.circles.read")
                || HasPerm(principal, "supervisor.circles.edit")
                || HasPerm(principal, "circles.invites.manage")));

        var canApprove = (HasPerm(principal, "circles.requests.approve") || HasPerm(principal, "circles.edit"))
            && (isSupervisorInScope || isTeacherOfCircle);

        var hasStaffView = isSupervisorInScope && HasPerm(principal, "dashboard.read");

        if (canModerate || canApprove || hasStaffView)
        {
            return new CircleAccessContext(userId, displayName, roleLabel, false, true, canModerate, canApprove);
        }

        // Student or Guardian membership check: active enrollment in this circle linked to app_users.student_id or guardian_students.
        var isMember = await IsEnrolledMemberAsync(conn, userId, circleId, ct);
        return new CircleAccessContext(userId, displayName, roleLabel, false, isMember, false, false);
    }

    public async Task<bool> IsCircleWithinUserScopeAsync(NpgsqlConnection conn, Guid userId, Guid circleId, Guid? circleTeacherId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("""
            SELECT
              EXISTS(SELECT 1 FROM app_user_scopes WHERE user_id = @uid) AS has_any_scope,
              EXISTS(SELECT 1 FROM app_user_scopes WHERE user_id = @uid AND scope_type = 'circle' AND scope_id = @cid) AS has_circle,
              EXISTS(SELECT 1 FROM app_user_scopes WHERE user_id = @uid AND scope_type = 'teacher' AND scope_id = @tid) AS has_teacher;
            """, conn);
        cmd.Parameters.AddWithValue("uid", userId);
        cmd.Parameters.AddWithValue("cid", circleId);
        cmd.Parameters.AddWithValue("tid", (object?)circleTeacherId ?? DBNull.Value);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return false;
        var hasAnyScope = r.GetBoolean(0);
        if (!hasAnyScope) return true; // Unrestricted supervisor/approver scope.
        return r.GetBoolean(1) || r.GetBoolean(2);
    }

    public async Task<bool> IsEnrolledMemberAsync(NpgsqlConnection conn, Guid userId, Guid circleId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("""
            SELECT EXISTS(
                SELECT 1
                FROM circle_enrollments ce
                JOIN students s ON s.id = ce.student_id AND s.is_trashed = FALSE
                WHERE ce.circle_id = @cid
                  AND ce.status = 'active'
                  AND ce.is_trashed = FALSE
                  AND (
                      ce.student_id = (SELECT student_id FROM app_users WHERE id = @uid)
                      OR EXISTS(SELECT 1 FROM guardian_students gs WHERE gs.user_id = @uid AND gs.student_id = ce.student_id)
                  )
            );
            """, conn);
        cmd.Parameters.AddWithValue("uid", userId);
        cmd.Parameters.AddWithValue("cid", circleId);
        return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
    }
}
