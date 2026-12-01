using System.Security.Claims;
using System.Text.Json;
using Npgsql;

namespace DarEltahfeez.Api;

/// <summary>Account access (lock, teacher link, supervision scope) written inside the caller's transaction (SUP-02/SUP-03).</summary>
public static partial class AuthEndpoints
{
    private sealed record AccessScope(Guid[] Circles, Guid[] Teachers);

    /// <summary>
    /// Keeps only live circles and teachers. A trashed one is ignored (the form re-sends old ids), an id that never existed is an error.
    /// </summary>
    private static async Task<(IResult? Error, AccessScope Scope)> ResolveScopeAsync(NpgsqlDataSource db, Guid[]? circleIds, Guid[]? teacherIds, CancellationToken ct)
    {
        var circles = await LiveIdsAsync(db, "circles", (circleIds ?? []).Distinct().ToArray(), ct);
        if (circles is null) return (Problem("scopeCircleIds", "بعض الحلقات المحددة غير موجودة."), new AccessScope([], []));
        var teachers = await LiveIdsAsync(db, "teachers", (teacherIds ?? []).Distinct().ToArray(), ct);
        if (teachers is null) return (Problem("scopeTeacherIds", "بعض المعلمات المحددة غير موجودة."), new AccessScope([], []));
        return (null, new AccessScope(circles, teachers));
    }

    private static IResult Problem(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    private static async Task<Guid[]?> LiveIdsAsync(NpgsqlDataSource db, string table, Guid[] ids, CancellationToken ct)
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

    /// <summary>Checks that apply before any write when the request carries access settings.</summary>
    private static async Task<(IResult? Error, AccessScope Scope)> ValidateAccessAsync(
        ClaimsPrincipal principal, NpgsqlDataSource db, Guid id, bool isLocked, string? lockReason,
        Guid? teacherId, Guid[]? circleIds, Guid[]? teacherIds, CancellationToken ct)
    {
        var empty = new AccessScope([], []);
        if (GetActorId(principal) == id && isLocked)
            return (Results.Conflict(new { message = "لا يمكنك قفل حسابك الحالي. استخدم حساب مدير آخر." }), empty);
        if (isLocked && string.IsNullOrWhiteSpace(lockReason))
            return (Problem("lockReason", "اكتب سبب قفل الحساب."), empty);
        var linkError = await ValidateTeacherLinkAsync(db, id, teacherId, ct);
        if (linkError is not null) return (linkError, empty);
        return await ResolveScopeAsync(db, circleIds, teacherIds, ct);
    }

    /// <summary>Updates lock and teacher link, replaces the scope rows when asked and writes the audit row. False = account not found.</summary>
    private static async Task<bool> ApplyAccessAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, ClaimsPrincipal principal, Guid id,
        bool isLocked, string? lockReason, Guid? teacherId, AccessScope scope, bool replaceScopes, CancellationToken ct)
    {
        var actorId = GetActorId(principal);
        bool currentLocked;
        Guid? currentTeacherId;
        await using (var current = new NpgsqlCommand("SELECT is_locked, teacher_id FROM app_users WHERE id=@id FOR UPDATE;", connection, transaction))
        {
            current.Parameters.AddWithValue("id", id);
            await using var reader = await current.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return false;
            currentLocked = reader.GetBoolean(0);
            currentTeacherId = reader.IsDBNull(1) ? null : reader.GetGuid(1);
        }

        var changed = isLocked != currentLocked || teacherId != currentTeacherId;
        var reason = isLocked ? lockReason?.Trim() : null;
        await using (var update = new NpgsqlCommand("""
            UPDATE app_users
            SET is_locked=@locked, teacher_id=@teacher, lock_reason=@lockReason,
                locked_at=CASE WHEN @locked THEN COALESCE(locked_at, now()) ELSE NULL END,
                locked_by=CASE WHEN @locked THEN COALESCE(locked_by, @actor) ELSE NULL END,
                session_version=session_version+CASE WHEN @changed THEN 1 ELSE 0 END,
                updated_at=now()
            WHERE id=@id;
            """, connection, transaction))
        {
            update.Parameters.AddWithValue("id", id);
            update.Parameters.AddWithValue("locked", isLocked);
            update.Parameters.AddWithValue("changed", changed);
            update.Parameters.AddWithValue("actor", actorId);
            AddNullable(update, "teacher", teacherId);
            AddNullable(update, "lockReason", reason);
            if (await update.ExecuteNonQueryAsync(ct) == 0) return false;
        }

        if (replaceScopes) await ReplaceScopesAsync(connection, transaction, id, actorId, scope, ct);

        await AuditLogWriter.WriteAsync(connection, transaction, actorId,
            principal.FindFirstValue("display_name") ?? "مدير النظام",
            "user.access.update", "app_user", id,
            detailsJson: JsonSerializer.Serialize(new { isLocked, teacherId, scopeCircles = scope.Circles, scopeTeachers = scope.Teachers }),
            requestPath: $"/api/admin/users/{id}/access", httpMethod: "PUT", cancellationToken: ct);
        return true;
    }

    private static async Task ReplaceScopesAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, Guid actorId, AccessScope scope, CancellationToken ct)
    {
        await using (var clear = new NpgsqlCommand("DELETE FROM app_user_scopes WHERE user_id=@id;", connection, transaction))
        {
            clear.Parameters.AddWithValue("id", id);
            await clear.ExecuteNonQueryAsync(ct);
        }
        foreach (var (type, ids) in new[] { ("circle", scope.Circles), ("teacher", scope.Teachers) })
        foreach (var scopeId in ids)
        {
            await using var insert = new NpgsqlCommand("""
                INSERT INTO app_user_scopes(user_id, scope_type, scope_id, created_by)
                VALUES (@user, @type, @scope, @actor);
                """, connection, transaction);
            insert.Parameters.AddWithValue("user", id);
            insert.Parameters.AddWithValue("type", type);
            insert.Parameters.AddWithValue("scope", scopeId);
            insert.Parameters.AddWithValue("actor", actorId);
            await insert.ExecuteNonQueryAsync(ct);
        }
    }
}
