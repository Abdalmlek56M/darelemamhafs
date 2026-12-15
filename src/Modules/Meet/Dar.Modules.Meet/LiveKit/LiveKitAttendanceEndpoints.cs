using System.Security.Claims;

namespace Dar.Modules.Meet.LiveKit;

public static class LiveKitAttendanceEndpoints
{
    public static readonly HashSet<string> AllowedKinds = new(StringComparer.Ordinal)
    {
        "join",
        "heartbeat",
        "leave",
    };

    public static IEndpointRouteBuilder MapLiveKitAttendanceEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/rooms").WithTags("livekit-rooms");

        group.MapPost("/{inviteCode}/attendance/{kind}", async Task<IResult> (
            string inviteCode,
            string kind,
            ClaimsPrincipal principal,
            LiveKitRoomRepository repo,
            LiveKitParticipantRepository participants,
            CancellationToken ct) =>
        {
            var normalized = kind.Trim().ToLowerInvariant();
            if (!AllowedKinds.Contains(normalized))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["kind"] = ["نوع حدث الحضور غير صحيح."] });

            var room = await repo.GetRoomByInviteCodeAsync(inviteCode, ct);
            if (room is null) return Results.NotFound(new { message = "الغرفة غير موجودة." });
            if (!string.Equals(room.Status, "open", StringComparison.OrdinalIgnoreCase) && normalized != "leave")
                return Results.Conflict(new { message = "انتهت الغرفة ولا يمكن تسجيل حضور إضافي." });

            var (userId, _) = LiveKitRoomEndpoints.ReadCaller(principal);
            var seconds = await participants.RecordAttendanceEventAsync(room.Id, userId, normalized, ct);
            return Results.Ok(new { ok = true, attendedSeconds = seconds });
        }).RequireAuthorization();

        group.MapGet("/session/{sessionId:guid}/attendance-suggestions", async Task<IResult> (
            Guid sessionId,
            ClaimsPrincipal principal,
            LiveKitSessionAttendance attendance,
            RoomHostAuthority hosts,
            CancellationToken ct) =>
        {
            var canRead = principal.HasClaim("permission", "teacher.attendance")
                || principal.HasClaim("permission", "attendance.edit")
                || principal.HasClaim("permission", "supervisor.attendance.correct");
            if (!canRead) return Results.Forbid();

            // Only the teacher who ran the session or someone who may host its circle (inside their scope).
            var owner = await attendance.GetSessionOwnerAsync(sessionId, ct);
            if (owner is null) return Results.NotFound(new { message = "الحصة غير موجودة." });
            var isOwnTeacher = LiveKitRoomEndpoints.ReadCaller(principal).TeacherId == owner.Value.SessionTeacherId;
            if (!isOwnTeacher && !await hosts.IsHostAsync(principal, owner.Value.CircleId, owner.Value.CircleTeacherId, ct))
                return Results.Json(new { message = "هذه الحصة خارج نطاقك." }, statusCode: StatusCodes.Status403Forbidden);

            var (roomId, teacherMinutes, students) = await attendance.GetSuggestionsAsync(sessionId, ct);
            return Results.Ok(new
            {
                roomId,
                teacherAttendedMinutes = teacherMinutes,
                students = students.Select(s => new
                {
                    studentId = s.StudentId,
                    userId = s.UserId,
                    attendedMinutes = s.AttendedMinutes,
                    suggestedStatus = s.SuggestedStatus,
                }),
            });
        }).RequireAuthorization();

        return app;
    }
}
