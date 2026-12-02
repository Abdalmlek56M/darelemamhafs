using System.Security.Claims;
using System.Text.RegularExpressions;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Common.Permissions;

/// <summary>
/// The read-side scope rule written once for both hosts. An account with no scope rows (or
/// users.manage) sees everything; a restricted account sees only its circles and the students
/// enrolled in them. Queries bind <c>scope_all</c>, <c>scope_circles</c> and <c>scope_teachers</c>
/// through <see cref="Bind"/> and use the SQL fragments below (or the <c>{{CIRCLE:col}}</c> tokens).
/// </summary>
public static partial class ScopeSql
{
    /// <summary>True when the circle (column or expression) is inside the bound scope.</summary>
    public static string CircleVisible(string circleColumn) => $"(@scope_all OR {circleColumn} = ANY(@scope_circles))";

    /// <summary>True when the student has a live enrollment in a circle inside the bound scope.</summary>
    public static string StudentVisible(string studentColumn) =>
        $"(@scope_all OR EXISTS(SELECT 1 FROM circle_enrollments scope_ce JOIN circles scope_c ON scope_c.id=scope_ce.circle_id " +
        $"WHERE scope_ce.student_id={studentColumn} AND scope_ce.is_trashed=FALSE AND scope_c.is_trashed=FALSE " +
        "AND scope_c.id = ANY(@scope_circles)))";

    /// <summary>True when the teacher (column or expression) is inside the bound scope.</summary>
    public static string TeacherVisible(string teacherColumn) => $"(@scope_all OR {teacherColumn} = ANY(@scope_teachers))";

    /// <summary>Replaces {{CIRCLE:col}}, {{TEACHER:col}} and {{STUDENT:col}} tokens with the fragments above.</summary>
    public static string Apply(string sql) => Tokens().Replace(sql, match => match.Groups[1].Value switch
    {
        "CIRCLE" => CircleVisible(match.Groups[2].Value),
        "TEACHER" => TeacherVisible(match.Groups[2].Value),
        _ => StudentVisible(match.Groups[2].Value),
    });

    [GeneratedRegex(@"\{\{(CIRCLE|TEACHER|STUDENT):([A-Za-z_.]+)\}\}")]
    private static partial Regex Tokens();

    /// <summary>A command whose scope tokens are replaced and whose scope parameters are bound.</summary>
    public static async Task<NpgsqlCommand> CommandAsync(NpgsqlDataSource db, ClaimsPrincipal principal, string sql, CancellationToken ct)
    {
        var scope = await LoadAsync(db, principal, ct);
        var command = db.CreateCommand(Apply(sql));
        Bind(command, scope);
        return command;
    }

    public static async Task<AccessScope> LoadAsync(NpgsqlDataSource db, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        return await ScopeLoader.LoadAsync(connection, principal, ct);
    }

    public static void Bind(NpgsqlCommand command, AccessScope scope)
    {
        command.Parameters.AddWithValue("scope_all", scope.All);
        command.Parameters.Add(new NpgsqlParameter("scope_circles", NpgsqlDbType.Array | NpgsqlDbType.Uuid)
            { Value = scope.All ? Array.Empty<Guid>() : scope.CircleIds });
        command.Parameters.Add(new NpgsqlParameter("scope_teachers", NpgsqlDbType.Array | NpgsqlDbType.Uuid)
            { Value = scope.All ? Array.Empty<Guid>() : scope.TeacherIds });
    }
}
