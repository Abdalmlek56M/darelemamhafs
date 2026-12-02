using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Common.Permissions;

/// <summary>
/// Who may enroll which students. A restricted account may only enroll its own students or students that have no
/// live enrollment at all (unassigned ones). Moved unchanged from the legacy host so both hosts answer alike.
/// </summary>
public static class EnrollableStudentsGuard
{
    /// <summary>Counts the requested students the account may not enroll (0 = all allowed). Binds @students and the scope parameters.</summary>
    public static string BlockedCountSql { get; } =
        $"SELECT COUNT(*) FROM unnest(@students) AS requested(id) WHERE NOT (NOT EXISTS(SELECT 1 FROM circle_enrollments live WHERE live.student_id=requested.id AND live.is_trashed=FALSE) OR {ScopeSql.StudentVisible("requested.id")});";

    /// <summary>Null when every student may be enrolled; otherwise the 403 answer.</summary>
    public static async Task<IResult?> RequireAsync(NpgsqlDataSource db, ClaimsPrincipal principal, Guid[] studentIds, CancellationToken ct)
    {
        var scope = await ScopeSql.LoadAsync(db, principal, ct);
        if (scope.All) return null;
        await using var command = db.CreateCommand(BlockedCountSql);
        ScopeSql.Bind(command, scope);
        command.Parameters.Add(new NpgsqlParameter("students", NpgsqlDbType.Array | NpgsqlDbType.Uuid) { Value = studentIds });
        return Convert.ToInt64(await command.ExecuteScalarAsync(ct)) == 0 ? null : StudentScopeGuard.Denied();
    }
}
