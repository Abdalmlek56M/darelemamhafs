using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Dar.Common.Permissions;

/// <summary>The 403 a restricted account gets for a student outside its circles (same body as the legacy API).</summary>
public static class StudentScopeGuard
{
    public static IResult Denied() =>
        Results.Json(new { message = UnscopedOnlyEndpointFilter.DeniedMessage }, statusCode: StatusCodes.Status403Forbidden);

    /// <summary>Null when the student is visible to the account; otherwise the 403 answer.</summary>
    public static async Task<IResult?> RequireAsync(NpgsqlDataSource db, ClaimsPrincipal principal, Guid studentId, CancellationToken ct)
    {
        var scope = await ScopeSql.LoadAsync(db, principal, ct);
        if (scope.All) return null;
        await using var command = db.CreateCommand($"SELECT {ScopeSql.StudentVisible("@student")};");
        ScopeSql.Bind(command, scope);
        command.Parameters.AddWithValue("student", studentId);
        return await command.ExecuteScalarAsync(ct) is true ? null : Denied();
    }
}
