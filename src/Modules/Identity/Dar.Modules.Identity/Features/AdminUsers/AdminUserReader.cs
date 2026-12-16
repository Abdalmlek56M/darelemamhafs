using Dar.Common.Domain;
using Dar.Common.Pagination;
using Npgsql;

namespace Dar.Modules.Identity.Features.AdminUsers;

/// <summary>The read side of the users screen: the account list with permissions and scope ids, and the small look-ups the guards use.</summary>
public sealed class AdminUserReader(NpgsqlDataSource db)
{
    private const string ListSql = """
        SELECT id, username, display_name, is_active, is_locked, teacher_id, lock_reason, created_at,
               COALESCE((SELECT array_agg(scope_id) FROM app_user_scopes s
                         WHERE s.user_id = app_users.id AND s.scope_type = 'circle'), ARRAY[]::uuid[]) AS scope_circles,
               COALESCE((SELECT array_agg(scope_id) FROM app_user_scopes s
                         WHERE s.user_id = app_users.id AND s.scope_type = 'teacher'), ARRAY[]::uuid[]) AS scope_teachers,
               gender,
               COUNT(*) OVER() AS total,
               ARRAY(SELECT permission_code FROM user_permissions p WHERE p.user_id = app_users.id ORDER BY permission_code) AS permissions,
               role_code,
               email,
               (google_subject IS NOT NULL) AS google_linked,
               student_id,
               COALESCE((SELECT array_agg(student_id) FROM guardian_students gs WHERE gs.user_id = app_users.id), ARRAY[]::uuid[]) AS guardian_students,
               COALESCE(registration_source, 'admin') AS registration_source,
               country,
               nationality,
               date_of_birth,
               phone,
               is_whatsapp_confirmed,
               whatsapp_phone,
               telegram_handle,
               native_language,
               marital_status,
               dar_profile_complete(app_users), profile_review_requested_at
        FROM app_users
        WHERE (@search = '' OR strpos(lower(concat_ws(' ', display_name, username, email, phone, whatsapp_phone, country)), lower(@search)) > 0)
          AND (@role = '' OR role_code = @role OR
            (@role = 'unlinked' AND role_code IN ('student','guardian') AND student_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM guardian_students gs WHERE gs.user_id = app_users.id)))
        ORDER BY created_at DESC, username, id
        """;

    public async Task<(List<AdminUserResponse> Rows, long Total)> ListAsync(PageRequest paging, bool paged, CancellationToken ct, string? search = null, string? role = null)
    {
        await using var cmd = db.CreateCommand(paged ? ListSql + " LIMIT @take OFFSET @skip" : ListSql);
        cmd.Parameters.AddWithValue("search", search?.Trim() ?? "");
        cmd.Parameters.AddWithValue("role", role?.Trim() ?? "");
        if (paged)
        {
            cmd.Parameters.AddWithValue("take", paging.PageSize);
            cmd.Parameters.AddWithValue("skip", paging.Offset);
        }
        var rows = new List<AdminUserResponse>();
        long total = 0;
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                rows.Add(Map(reader));
            }
        }
        return (rows, await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct));
    }

    private static AdminUserResponse Map(NpgsqlDataReader r)
    {
        var perms = r.GetFieldValue<string[]>(12);
        var roleCode = r.IsDBNull(13) ? SystemRoles.InferFromPermissions(perms) : r.GetString(13);
        DateOnly? dob = r.IsDBNull(21) ? null : r.GetFieldValue<DateOnly>(21);
        return new(
            r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetBoolean(3), r.GetBoolean(4),
            r.IsDBNull(5) ? null : r.GetGuid(5), r.IsDBNull(6) ? null : r.GetString(6), r.GetFieldValue<DateTimeOffset>(7),
            perms, r.GetFieldValue<Guid[]>(8), r.GetFieldValue<Guid[]>(9), r.IsDBNull(10) ? null : r.GetString(10),
            roleCode, r.IsDBNull(14) ? null : r.GetString(14), r.GetBoolean(15),
            r.IsDBNull(16) ? null : r.GetGuid(16), r.GetFieldValue<Guid[]>(17), r.GetString(18),
            r.IsDBNull(19) ? null : r.GetString(19),
            r.IsDBNull(20) ? null : r.GetString(20),
            dob?.ToString("yyyy-MM-dd"),
            r.IsDBNull(22) ? null : r.GetString(22),
            !r.IsDBNull(23) && r.GetBoolean(23),
            r.IsDBNull(24) ? null : r.GetString(24),
            r.IsDBNull(25) ? null : r.GetString(25),
            r.IsDBNull(26) ? null : r.GetString(26),
            r.IsDBNull(27) ? null : r.GetString(27),
            r.GetBoolean(28),
            r.IsDBNull(29) ? null : r.GetFieldValue<DateTimeOffset>(29));
    }

    public async Task<string[]> PermissionsOfAsync(Guid id, CancellationToken ct)
    {
        var codes = new List<string>();
        await using var cmd = db.CreateCommand("SELECT permission_code FROM user_permissions WHERE user_id=@id ORDER BY permission_code;");
        cmd.Parameters.AddWithValue("id", id);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) codes.Add(reader.GetString(0));
        return codes.ToArray();
    }

    /// <summary>The live ids among <paramref name="ids"/>; null when one id names no row at all (a trashed row is skipped, not an error).</summary>
    public async Task<Guid[]?> LiveIdsAsync(string table, Guid[] ids, CancellationToken ct)
    {
        if (ids.Length == 0) return [];
        var live = new List<Guid>();
        var known = 0;
        await using var cmd = db.CreateCommand($"SELECT id, is_trashed FROM {table} WHERE id = ANY(@ids);");
        cmd.Parameters.AddWithValue("ids", ids);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            known++;
            if (!reader.GetBoolean(1)) live.Add(reader.GetGuid(0));
        }
        return known == ids.Length ? live.ToArray() : null;
    }

    public Task<bool> TeacherIsLinkableAsync(Guid teacherId, CancellationToken ct) => ScalarAsync(
        "SELECT EXISTS(SELECT 1 FROM teachers WHERE id=@id AND is_trashed=FALSE AND status IN ('active','inactive'));", ("id", teacherId), null, ct);

    public Task<bool> TeacherLinkedElsewhereAsync(Guid teacherId, Guid? userId, CancellationToken ct) => userId is null
        ? ScalarAsync("SELECT EXISTS(SELECT 1 FROM app_users WHERE teacher_id=@teacher);", ("teacher", teacherId), null, ct)
        : ScalarAsync("SELECT EXISTS(SELECT 1 FROM app_users WHERE teacher_id=@teacher AND id<>@userId);", ("teacher", teacherId), ("userId", userId.Value), ct);

    public Task<bool> IsActiveUserManagerAsync(Guid id, CancellationToken ct) => ScalarAsync("""
        SELECT EXISTS(SELECT 1 FROM app_users u JOIN user_permissions p ON p.user_id=u.id AND p.permission_code='users.manage'
                      WHERE u.id=@id AND u.is_active=TRUE);
        """, ("id", id), null, ct);

    public Task<bool> HasOtherActiveUserManagerAsync(Guid id, CancellationToken ct) => ScalarAsync("""
        SELECT EXISTS(SELECT 1 FROM app_users u JOIN user_permissions p ON p.user_id=u.id AND p.permission_code='users.manage'
                      WHERE u.id<>@id AND u.is_active=TRUE);
        """, ("id", id), null, ct);

    private async Task<bool> ScalarAsync(string sql, (string Name, object Value) first, (string Name, object Value)? second, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(sql);
        cmd.Parameters.AddWithValue(first.Name, first.Value);
        if (second is { } extra) cmd.Parameters.AddWithValue(extra.Name, extra.Value);
        return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
    }
}
