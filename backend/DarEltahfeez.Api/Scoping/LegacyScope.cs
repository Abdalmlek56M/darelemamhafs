using System.Security.Claims;
using Dar.Common.Permissions;
using Npgsql;
using NpgsqlTypes;

namespace DarEltahfeez.Api.Scoping;

/// <summary>
/// Legacy entry point of the read-side scope rule. The rule itself lives in
/// <see cref="ScopeSql"/> (Dar.Common) and is shared with the new host; only the legacy
/// write guards stay here.
/// </summary>
internal static class LegacyScope
{
    public static string CircleVisible(string circleColumn) => ScopeSql.CircleVisible(circleColumn);
    public static string StudentVisible(string studentColumn) => ScopeSql.StudentVisible(studentColumn);
    public static string TeacherVisible(string teacherColumn) => ScopeSql.TeacherVisible(teacherColumn);
    public static string Apply(string sql) => ScopeSql.Apply(sql);

    public static Task<NpgsqlCommand> CommandAsync(NpgsqlDataSource db, ClaimsPrincipal principal, string sql, CancellationToken ct) =>
        ScopeSql.CommandAsync(db, principal, sql, ct);

    public static Task<AccessScope> LoadAsync(NpgsqlDataSource db, ClaimsPrincipal principal, CancellationToken ct) =>
        ScopeSql.LoadAsync(db, principal, ct);

    public static void Bind(NpgsqlCommand command, AccessScope scope) => ScopeSql.Bind(command, scope);

    /// <summary>
    /// 403 unless every student is already inside the account's scope or has no live enrollment at all
    /// (a restricted account may only enroll its own students or unassigned ones). Null means allowed.
    /// </summary>
    public static async Task<IResult?> RequireEnrollableStudentsAsync(NpgsqlDataSource db, ClaimsPrincipal principal, Guid[] studentIds, CancellationToken ct)
    {
        var scope = await LoadAsync(db, principal, ct);
        if (scope.All) return null;
        await using var command = db.CreateCommand($"SELECT COUNT(*) FROM unnest(@students) AS requested(id) WHERE NOT (NOT EXISTS(SELECT 1 FROM circle_enrollments live WHERE live.student_id=requested.id AND live.is_trashed=FALSE) OR {StudentVisible("requested.id")});");
        Bind(command, scope);
        command.Parameters.Add(new NpgsqlParameter("students", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = studentIds });
        return Convert.ToInt64(await command.ExecuteScalarAsync(ct)) == 0 ? null : ScopeArgument.Denied();
    }

    /// <summary>403 unless the student is visible to the account; null means allowed.</summary>
    public static async Task<IResult?> RequireStudentAsync(NpgsqlDataSource db, ClaimsPrincipal principal, Guid studentId, CancellationToken ct)
    {
        var scope = await LoadAsync(db, principal, ct);
        if (scope.All) return null;
        await using var command = db.CreateCommand($"SELECT {StudentVisible("@student")};");
        Bind(command, scope);
        command.Parameters.AddWithValue("student", studentId);
        return await command.ExecuteScalarAsync(ct) is true ? null : ScopeArgument.Denied();
    }
}
