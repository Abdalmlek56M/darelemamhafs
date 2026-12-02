using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;
using Npgsql;

namespace Dar.Modules.Attendance.Features.TeacherAttendance;

/// <summary>
/// A restricted account may only mark slots of its own circles, and only for teachers of its own scope: the target is the
/// slot's circle and the teacher the mark names (the circle's own teacher when none is named). An unknown slot is refused.
/// Accounts without scope rows (and users.manage) pass. Same rule and answer as the legacy filter, applied after the body is bound.
/// </summary>
public sealed class TeacherMarkScopeFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (http.User.Identity?.IsAuthenticated != true) return await next(context);
        var dataSource = http.RequestServices.GetRequiredService<NpgsqlDataSource>();
        await using var connection = await dataSource.OpenConnectionAsync(http.RequestAborted);
        var scope = await ScopeLoader.LoadAsync(connection, http.User, http.RequestAborted);
        if (scope.All) return await next(context);

        var request = context.Arguments.OfType<TeacherAttendanceMarkRequest>().FirstOrDefault();
        var target = request is null ? ScopeTarget.UnlinkedTarget : await ResolveAsync(connection, request, http.RequestAborted);
        return ScopedEntityRules.Allows(scope, target)
            ? await next(context)
            : Results.Json(new { message = UnscopedOnlyEndpointFilter.DeniedMessage }, statusCode: StatusCodes.Status403Forbidden);
    }

    private static async Task<ScopeTarget> ResolveAsync(NpgsqlConnection connection, TeacherAttendanceMarkRequest request, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT ss.circle_id,c.teacher_id FROM circle_schedule_slots ss JOIN circles c ON c.id=ss.circle_id WHERE ss.id=@slot;", connection);
        command.Parameters.AddWithValue("slot", request.ScheduleSlotId);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return ScopeTarget.UnlinkedTarget;
        return new ScopeTarget(reader.GetGuid(0), request.TeacherId ?? (reader.IsDBNull(1) ? null : reader.GetGuid(1)));
    }
}
