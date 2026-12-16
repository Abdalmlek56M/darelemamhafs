using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Dar.Common.Accounts;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Security;
using Npgsql;

namespace Dar.Modules.Identity.Features.AdminUsers;

/// <summary>The SQL of the users screen's writes. Every method runs on the caller's connection and transaction.</summary>
public static class AdminUserWriter
{
    private static object Db(object? value) => value ?? DBNull.Value;

    public static async Task InsertAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, AdminUserWriteRequest request, string? gender, string roleCode, string? email, CancellationToken ct)
    {
        await using var insert = new NpgsqlCommand("""
            INSERT INTO app_users(id, username, display_name, email, password_hash, is_active, is_locked, teacher_id, student_id, role_code, registration_source, locked_at, lock_reason, gender)
            VALUES (@id, @username, @display, @email, @hash, TRUE, @locked, @teacher, @student, @role, 'admin',
                    CASE WHEN @locked THEN now() ELSE NULL END,
                    CASE WHEN @locked THEN @lockReason ELSE NULL END,
                    @gender);
            """, connection, tx);
        insert.Parameters.AddWithValue("id", id);
        insert.Parameters.AddWithValue("username", request.Username.Trim().ToLowerInvariant());
        insert.Parameters.AddWithValue("display", request.DisplayName.Trim());
        insert.Parameters.AddWithValue("email", Db(email));
        insert.Parameters.AddWithValue("hash", PasswordHash.Hash(request.Password!));
        insert.Parameters.AddWithValue("locked", request.IsLocked);
        insert.Parameters.AddWithValue("teacher", Db(request.TeacherId));
        insert.Parameters.AddWithValue("student", Db(request.StudentId));
        insert.Parameters.AddWithValue("role", roleCode);
        insert.Parameters.AddWithValue("lockReason", Db(request.IsLocked ? request.LockReason?.Trim() : null));
        insert.Parameters.AddWithValue("gender", Db(gender));
        await insert.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Updates name, role, email, student link, state, gender and (when given) the password; clears google_subject if email changed.</summary>
    public static async Task<bool> UpdateAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, AdminUserWriteRequest request, string? gender, string roleCode, string? email, CancellationToken ct)
    {
        var withPassword = !string.IsNullOrEmpty(request.Password);
        var sql = """
            UPDATE app_users
            SET username=@username,
                display_name=@display,
                email=@email,
                google_subject=CASE WHEN COALESCE(lower(email), '') <> COALESCE(@email, '') THEN NULL ELSE google_subject END,
                student_id=@student,
                role_code=@role,
                is_active=@active,
                gender=@gender,
            """ + (withPassword ? " password_hash=@hash, " : "")
            + " session_version=session_version+CASE WHEN @bump OR COALESCE(lower(email), '') <> COALESCE(@email, '') THEN 1 ELSE 0 END, updated_at=now() WHERE id=@id;";
        await using var update = new NpgsqlCommand(sql, connection, tx);
        update.Parameters.AddWithValue("id", id);
        update.Parameters.AddWithValue("username", request.Username.Trim().ToLowerInvariant());
        update.Parameters.AddWithValue("display", request.DisplayName.Trim());
        update.Parameters.AddWithValue("email", Db(email));
        update.Parameters.AddWithValue("student", Db(request.StudentId));
        update.Parameters.AddWithValue("role", roleCode);
        update.Parameters.AddWithValue("active", request.IsActive);
        update.Parameters.AddWithValue("gender", Db(gender));
        update.Parameters.AddWithValue("bump", !request.IsActive || withPassword);
        if (withPassword) update.Parameters.AddWithValue("hash", PasswordHash.Hash(request.Password!));
        return await update.ExecuteNonQueryAsync(ct) > 0;
    }

    public static async Task<Guid?> EnsureStudentForAdminUserAsync(
        NpgsqlConnection connection, NpgsqlTransaction tx, Guid userId, string displayName, string? gender, string roleCode, Guid? studentId, CancellationToken ct)
    {
        if (studentId.HasValue || !string.Equals(roleCode, SystemRoles.Student, StringComparison.OrdinalIgnoreCase))
            return studentId;
        var newStudentId = Guid.NewGuid();
        var studentCode = "STU-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(3));
        await using (var ins = new NpgsqlCommand("""
            INSERT INTO students (id, student_code, full_name, joined_on, status, notes, gender)
            VALUES (@id, @code, @name, CURRENT_DATE, 'active', 'أُنشئ تلقائيًا مع حساب الطالب من الإدارة', @gender);
            """, connection, tx))
        {
            ins.Parameters.AddWithValue("id", newStudentId);
            ins.Parameters.AddWithValue("code", studentCode);
            ins.Parameters.AddWithValue("name", displayName.Trim());
            ins.Parameters.AddWithValue("gender", Db(gender));
            await ins.ExecuteNonQueryAsync(ct);
        }
        await using (var link = new NpgsqlCommand("UPDATE app_users SET student_id = @sid, updated_at = now() WHERE id = @uid;", connection, tx))
        {
            link.Parameters.AddWithValue("sid", newStudentId);
            link.Parameters.AddWithValue("uid", userId);
            await link.ExecuteNonQueryAsync(ct);
        }
        return newStudentId;
    }

    public static async Task SyncLinkedPersonAsync(
        NpgsqlConnection connection, NpgsqlTransaction tx, Guid? studentId, Guid? teacherId, string displayName, string? gender, CancellationToken ct)
    {
        var name = displayName.Trim();
        if (studentId is { } sid)
        {
            await using var cmd = new NpgsqlCommand("""
                UPDATE students
                SET full_name = @name, gender = COALESCE(@gender, gender), updated_at = now()
                WHERE id = @sid AND is_trashed = FALSE;
                """, connection, tx);
            cmd.Parameters.AddWithValue("name", name);
            cmd.Parameters.AddWithValue("gender", Db(gender));
            cmd.Parameters.AddWithValue("sid", sid);
            await cmd.ExecuteNonQueryAsync(ct);
        }
        if (teacherId is { } tid)
        {
            await using var cmd = new NpgsqlCommand("""
                UPDATE teachers
                SET full_name = @name, gender = COALESCE(@gender, gender), updated_at = now()
                WHERE id = @tid AND is_trashed = FALSE;
                """, connection, tx);
            cmd.Parameters.AddWithValue("name", name);
            cmd.Parameters.AddWithValue("gender", Db(gender));
            cmd.Parameters.AddWithValue("tid", tid);
            await cmd.ExecuteNonQueryAsync(ct);
        }
    }

    public static async Task ReplaceGuardianStudentsAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid userId, Guid[]? studentIds, CancellationToken ct, string? roleCode = null)
    {
        if (roleCode is not null && !string.Equals(roleCode, "guardian", StringComparison.OrdinalIgnoreCase))
        {
            await using var clearOld = new NpgsqlCommand("DELETE FROM guardian_students WHERE user_id=@uid;", connection, tx);
            clearOld.Parameters.AddWithValue("uid", userId);
            await clearOld.ExecuteNonQueryAsync(ct);
            return;
        }
        if (studentIds is null) return;
        await using (var clear = new NpgsqlCommand("DELETE FROM guardian_students WHERE user_id=@uid;", connection, tx))
        {
            clear.Parameters.AddWithValue("uid", userId);
            await clear.ExecuteNonQueryAsync(ct);
        }
        foreach (var sid in studentIds.Distinct())
        {
            await using var ins = new NpgsqlCommand(
                "INSERT INTO guardian_students (user_id, student_id) VALUES (@uid, @sid) ON CONFLICT DO NOTHING;",
                connection, tx);
            ins.Parameters.AddWithValue("uid", userId);
            ins.Parameters.AddWithValue("sid", sid);
            await ins.ExecuteNonQueryAsync(ct);
        }
    }

    public static Task ReplacePermissionsAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, string[] codes, CancellationToken ct) =>
        UserPermissions.ReplaceAsync(connection, tx, id, codes, ct);

    public static async Task ReplaceScopesAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, Guid actorId, ScopeSelection scope, CancellationToken ct)
    {
        await using (var clear = new NpgsqlCommand("DELETE FROM app_user_scopes WHERE user_id=@id;", connection, tx))
        {
            clear.Parameters.AddWithValue("id", id);
            await clear.ExecuteNonQueryAsync(ct);
        }
        foreach (var (type, ids) in new[] { ("circle", scope.Circles), ("teacher", scope.Teachers) })
        foreach (var scopeId in ids)
        {
            await using var insert = new NpgsqlCommand(
                "INSERT INTO app_user_scopes(user_id, scope_type, scope_id, created_by) VALUES (@user, @type, @scope, @actor);", connection, tx);
            insert.Parameters.AddWithValue("user", id);
            insert.Parameters.AddWithValue("type", type);
            insert.Parameters.AddWithValue("scope", scopeId);
            insert.Parameters.AddWithValue("actor", actorId);
            await insert.ExecuteNonQueryAsync(ct);
        }
    }

    /// <summary>Soft-disables the account (no delete) and ends its sessions. False when no such account.</summary>
    public static async Task<bool> DeactivateAsync(NpgsqlDataSource db, Guid id, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("UPDATE app_users SET is_active=FALSE, session_version=session_version+1, updated_at=now() WHERE id=@id RETURNING id;");
        cmd.Parameters.AddWithValue("id", id);
        return await cmd.ExecuteScalarAsync(ct) is not null;
    }

    /// <summary>
    /// Lock state, teacher link, optional scope replacement and the audit row, in the caller's transaction. The session version moves when
    /// the lock or the link changed. False when the account does not exist.
    /// </summary>
    public static async Task<bool> ApplyAccessAsync(
        NpgsqlConnection connection, NpgsqlTransaction tx, ClaimsPrincipal principal, Guid id,
        AdminUserAccessRequest access, ScopeSelection scope, bool replaceScopes, CancellationToken ct)
    {
        var actorId = AuditActor.IdOrEmpty(principal);
        bool currentLocked;
        Guid? currentTeacherId;
        await using (var current = new NpgsqlCommand("SELECT is_locked, teacher_id FROM app_users WHERE id=@id FOR UPDATE;", connection, tx))
        {
            current.Parameters.AddWithValue("id", id);
            await using var reader = await current.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return false;
            currentLocked = reader.GetBoolean(0);
            currentTeacherId = reader.IsDBNull(1) ? null : reader.GetGuid(1);
        }
        var changed = access.IsLocked != currentLocked || access.TeacherId != currentTeacherId;
        if (!await UpdateAccessAsync(connection, tx, id, actorId, access, changed, ct)) return false;
        if (replaceScopes) await ReplaceScopesAsync(connection, tx, id, actorId, scope, ct);
        await AuditLogWriter.WriteAsync(connection, tx, actorId, principal.FindFirst("display_name")?.Value ?? "مدير النظام",
            "user.access.update", "app_user", id,
            detailsJson: JsonSerializer.Serialize(new { isLocked = access.IsLocked, teacherId = access.TeacherId, scopeCircles = scope.Circles, scopeTeachers = scope.Teachers }),
            requestPath: $"/api/admin/users/{id}/access", httpMethod: "PUT", cancellationToken: ct);
        return true;
    }

    private static async Task<bool> UpdateAccessAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, Guid actorId, AdminUserAccessRequest access, bool changed, CancellationToken ct)
    {
        await using var update = new NpgsqlCommand("""
            UPDATE app_users
            SET is_locked=@locked, teacher_id=@teacher, lock_reason=@lockReason,
                locked_at=CASE WHEN @locked THEN COALESCE(locked_at, now()) ELSE NULL END,
                locked_by=CASE WHEN @locked THEN COALESCE(locked_by, @actor) ELSE NULL END,
                session_version=session_version+CASE WHEN @changed THEN 1 ELSE 0 END,
                updated_at=now()
            WHERE id=@id;
            """, connection, tx);
        update.Parameters.AddWithValue("id", id);
        update.Parameters.AddWithValue("locked", access.IsLocked);
        update.Parameters.AddWithValue("changed", changed);
        update.Parameters.AddWithValue("actor", actorId);
        update.Parameters.AddWithValue("teacher", Db(access.TeacherId));
        update.Parameters.AddWithValue("lockReason", Db(access.IsLocked ? access.LockReason?.Trim() : null));
        return await update.ExecuteNonQueryAsync(ct) > 0;
    }
}
