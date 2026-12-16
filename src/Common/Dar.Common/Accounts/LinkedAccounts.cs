using Dar.Common.Security;
using Npgsql;

namespace Dar.Common.Accounts;

/// <summary>
/// Creating the sign-in account that belongs to a teacher or a student (or guardian) record. One copy for both
/// hosts, moved unchanged from the legacy auth endpoints: the account row and its permissions are written on the
/// caller's connection and transaction, so a failed record save leaves no account behind.
/// </summary>
public static class LinkedAccounts
{
    /// <summary>The permissions a student's guardian account receives.</summary>
    public static readonly string[] StudentPermissions = ["account.password.self"];

    /// <summary>Field errors for the username and password of a new account, or null. The keys differ per form.</summary>
    public static Dictionary<string, string[]>? ValidateCredentials(string? username, string? password, string usernameKey = "username", string passwordKey = "password")
    {
        var errors = new Dictionary<string, string[]>();
        var trimmed = username?.Trim() ?? string.Empty;
        if (trimmed.Length < 3 || trimmed.Length > 100)
            errors[usernameKey] = ["اسم المستخدم يجب أن يكون بين 3 و100 حرف."];
        if (string.IsNullOrEmpty(password) || password.Length < 6 || password.Length > 200)
            errors[passwordKey] = ["كلمة المرور يجب ألا تقل عن 6 أحرف وألا تتجاوز 200 حرف."];
        return errors.Count == 0 ? null : errors;
    }

    /// <summary>Inserts the account (lower-case username, hashed password) and its permissions; returns the new user id.</summary>
    public static async Task<Guid> CreateAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, string username, string displayName, string password,
        string[] permissionCodes, Guid? teacherId = null, Guid? studentId = null, string? guardianName = null,
        string? guardianPhone = null, string? gender = null, string? roleCode = null, CancellationToken ct = default)
    {
        var userId = Guid.NewGuid();
        var effectiveRole = !string.IsNullOrWhiteSpace(roleCode)
            ? roleCode.Trim().ToLowerInvariant()
            : teacherId.HasValue ? "teacher"
            : studentId.HasValue ? "student"
            : "student";
        await using (var insert = new NpgsqlCommand("""
            INSERT INTO app_users(id, username, display_name, password_hash, is_active, is_locked, teacher_id, student_id, guardian_name, guardian_phone, gender, role_code, registration_source)
            VALUES (@id, @username, @display, @hash, TRUE, FALSE, @teacher, @student, @guardianName, @guardianPhone, @gender, @roleCode, 'admin');
            """, connection, transaction))
        {
            insert.Parameters.AddWithValue("id", userId);
            insert.Parameters.AddWithValue("username", username.Trim().ToLowerInvariant());
            insert.Parameters.AddWithValue("display", displayName.Trim());
            insert.Parameters.AddWithValue("hash", PasswordHash.Hash(password));
            insert.Parameters.AddWithValue("teacher", (object?)teacherId ?? DBNull.Value);
            insert.Parameters.AddWithValue("student", (object?)studentId ?? DBNull.Value);
            insert.Parameters.AddWithValue("guardianName", BlankToNull(guardianName, false));
            insert.Parameters.AddWithValue("guardianPhone", BlankToNull(guardianPhone, false));
            insert.Parameters.AddWithValue("gender", BlankToNull(gender, true));
            insert.Parameters.AddWithValue("roleCode", effectiveRole);
            await insert.ExecuteNonQueryAsync(ct);
        }
        await UserPermissions.ReplaceAsync(connection, transaction, userId, permissionCodes, ct);
        return userId;
    }

    private static object BlankToNull(string? value, bool lower) =>
        string.IsNullOrWhiteSpace(value) ? DBNull.Value : lower ? value.Trim().ToLowerInvariant() : value.Trim();
}
