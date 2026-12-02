using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Requests;
using Dar.Modules.Attendance.Contracts;
using Npgsql;

namespace Dar.Modules.Attendance.Features.AdminRequests;

/// <summary>
/// POST /api/admin/requests/{id}/review: approve or reject a pending teacher request. The shared review service applies the
/// effect (absence, cancellation or correction) and refuses a locked payroll month; this handler closes the supervisors'
/// notification, tells the teacher and writes the audit rows in the same transaction. Same checks and messages as the legacy API.
/// </summary>
public sealed class AdminRequestReviewHandler(NpgsqlDataSource db)
{
    private const int MaxNoteLength = 2000;

    public async Task<IResult> ReviewAsync(Guid id, AdminReviewRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
        if (note is { Length: > MaxNoteLength })
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["note"] = ["الملاحظة طويلة جدًا."] });

        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var actor = AuditActor.IdOf(principal);
        var result = await RequestReviewService.ReviewAsync(connection, transaction, id, request.Approve, note, actor ?? Guid.Empty, null, ct);
        if (result.Outcome != RequestReviewOutcome.Ok)
        {
            await transaction.RollbackAsync(ct);
            return RequestReviewReplies.Refusal(result.Outcome, RequestReviewReplies.AdminLockedMessage);
        }

        if (result.Type == "correction" && result.Correction is { } correction)
            await AdminRequestAudit.WriteAsync(connection, transaction, principal, "request.correction.apply", "teacher_attendance", result.AttendanceId,
                JsonSerializer.Serialize(new { oldDuration = correction.OldDuration, oldStatus = correction.OldStatus, newDuration = correction.NewDuration, newStatus = correction.NewStatus, amount = correction.Amount }), id, ct);

        await RequestNotifications.ResolveForSupervisorsAsync(connection, transaction, id, actor, request.Approve ? "تم اعتماد الطلب." : "تم رفض الطلب.", ct);
        await RequestNotifications.NotifyTeacherAsync(connection, transaction, result.TeacherId, id,
            request.Approve ? "تم اعتماد طلبك" : "تم رفض طلبك",
            request.Approve ? "تمت مراجعة الطلب واعتماده." : $"تم رفض الطلب. {note ?? string.Empty}".Trim(),
            $"request-review:{id}", ct);
        await AdminRequestAudit.WriteAsync(connection, transaction, principal, "request.review", "attendance_request", id,
            JsonSerializer.Serialize(new { approved = request.Approve, note, type = result.Type }), id, ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new RequestStatusReply(id, result.Status!));
    }
}
