using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Permissions;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Hifz;

public static partial class HifzEndpoints
{
    private static bool ValidRange(int? from, int? to) =>
        from is not (< 1 or > 286) && (to is null || (from.HasValue && to >= from && to <= 286));

    private static bool OptionalInteger(JsonElement data, string name, out int? value)
    {
        value = null;
        if (!data.TryGetProperty(name, out var item) || item.ValueKind == JsonValueKind.Null) return true;
        if (item.ValueKind != JsonValueKind.Number || !item.TryGetInt32(out var number)) return false;
        value = number;
        return true;
    }

    // Student-level access alone cannot authorize a write against an arbitrary circle.
    // A null principal denotes the already authenticated and signed service route.
    private static async Task<bool> MatchesEnrollmentAsync(NpgsqlConnection conn, ClaimsPrincipal? user,
        Guid studentId, Guid? circleId, CancellationToken ct)
    {
        Guid? teacherId = null;
        if (user is not null)
        {
            var management = user.HasClaim("permission", "users.manage")
                || user.HasClaim("permission", "students.read") || user.HasClaim("permission", "supervisor.students.read");
            if (!management && Guid.TryParse(user.FindFirstValue("teacher_id"), out var linkedTeacher))
            {
                if (circleId is null) return false;
                teacherId = linkedTeacher;
            }
            if (circleId is { } id)
            {
                var scope = await ScopeLoader.LoadAsync(conn, user, ct);
                if (!scope.All && !scope.CircleIds.Contains(id))
                {
                    if (scope.TeacherIds.Length == 0) return false;
                    await using var tCmd = new NpgsqlCommand(
                        "SELECT EXISTS(SELECT 1 FROM circles WHERE id = @cid AND is_trashed = FALSE AND teacher_id = ANY(@tids));", conn);
                    tCmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = id;
                    tCmd.Parameters.Add("tids", NpgsqlDbType.Array | NpgsqlDbType.Uuid).Value = scope.TeacherIds.ToArray();
                    if (!(bool)(await tCmd.ExecuteScalarAsync(ct) ?? false)) return false;
                }
            }
        }
        await using var cmd = new NpgsqlCommand("""
            SELECT EXISTS (
                SELECT 1 FROM students s
                WHERE s.id = @student AND NOT s.is_trashed AND (@circle IS NULL OR EXISTS (
                    SELECT 1 FROM circle_enrollments e
                    JOIN circles c ON c.id = e.circle_id AND NOT c.is_trashed
                    WHERE e.student_id = s.id AND e.circle_id = @circle AND NOT e.is_trashed
                      AND (@teacher IS NULL OR c.teacher_id = @teacher)
                ))
            );
            """, conn);
        cmd.Parameters.Add("student", NpgsqlDbType.Uuid).Value = studentId;
        cmd.Parameters.Add("circle", NpgsqlDbType.Uuid).Value = (object?)circleId ?? DBNull.Value;
        cmd.Parameters.Add("teacher", NpgsqlDbType.Uuid).Value = (object?)teacherId ?? DBNull.Value;
        return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
    }
}
