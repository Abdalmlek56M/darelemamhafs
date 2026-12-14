using Dar.Common.Domain;

namespace Dar.Modules.Identity.Features.AdminUsers;

/// <summary>The field checks of the users screen that need no database. Messages are the legacy Arabic texts.</summary>
public static class AdminUserRules
{
    public static Dictionary<string, string[]> Problem(string field, string message) => new() { [field] = [message] };

    /// <summary>Create: username 3 to 100, display name up to 160, password 6 to 200 characters.</summary>
    public static Dictionary<string, string[]>? CreateErrors(AdminUserWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        var username = request.Username;
        if (string.IsNullOrWhiteSpace(username) || username.Trim().Length is < 3 or > 100)
            errors["username"] = ["اسم المستخدم يجب أن يكون بين 3 و100 حرف."];
        if (string.IsNullOrWhiteSpace(request.DisplayName) || request.DisplayName.Trim().Length > 160)
            errors["displayName"] = ["اسم العرض مطلوب وبحد أقصى 160 حرفًا."];
        if (string.IsNullOrEmpty(request.Password) || request.Password.Length is < 6 or > 200)
            errors["password"] = ["كلمة المرور يجب ألا تقل عن 6 حرفًا وألا تتجاوز 200 حرف."];
        return errors.Count == 0 ? null : errors;
    }

    /// <summary>Update: the display name and username first (one error at a time, as before).</summary>
    public static Dictionary<string, string[]>? NameErrors(AdminUserWriteRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.DisplayName) || request.DisplayName.Trim().Length > 160)
            return Problem("displayName", "اسم العرض مطلوب وبحد أقصى 160 حرفًا.");
        if (string.IsNullOrWhiteSpace(request.Username) || request.Username.Trim().Length > 100)
            return Problem("username", "اسم المستخدم مطلوب وبحد أقصى 100 حرف.");
        return null;
    }

    public static Dictionary<string, string[]>? PermissionListErrors(string[]? codes)
    {
        if (codes is null) return Problem("permissionCodes", "حدد الصلاحيات المطلوبة للحساب.");
        return codes.Any(code => !PermissionCodes.IsKnown(code)) ? Problem("permissionCodes", "توجد صلاحيات غير معروفة.") : null;
    }

    public static Dictionary<string, string[]>? NewPasswordErrors(string? password) =>
        !string.IsNullOrEmpty(password) && password.Length is < 6 or > 200
            ? Problem("password", "كلمة المرور الجديدة يجب أن تكون بين 6 و200 حرف.")
            : null;

    public static Dictionary<string, string[]>? LockReasonErrors(bool isLocked, string? reason) =>
        isLocked && string.IsNullOrWhiteSpace(reason) ? Problem("lockReason", "اكتب سبب قفل الحساب.") : null;

    public static Dictionary<string, string[]>? GenderErrors(string? gender, out string? normalized) =>
        MemberGender.TryNormalize(gender, out normalized) ? null : Problem("gender", MemberGender.InvalidMessage);

    public static bool KeepsUserManager(string[] codes) => codes.Contains("users.manage", StringComparer.Ordinal);
}
