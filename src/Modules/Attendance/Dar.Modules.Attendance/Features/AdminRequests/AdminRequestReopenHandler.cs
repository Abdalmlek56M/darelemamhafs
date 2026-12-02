using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Domain;
using Dar.Common.Payroll;
using Dar.Common.Requests;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Persistence;
using Npgsql;

namespace Dar.Modules.Attendance.Features.AdminRequests;

/// <summary>
/// POST /api/admin/requests/{id}/reopen: send an approved request back to the supervisors. Its effect on attendance and on the
/// session is undone first, so a locked payroll month refuses the reopen. The supervisors' notification is opened again and
/// the teacher is told. Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class AdminRequestReopenHandler(NpgsqlDataSource db, AdminRequestRepository repository, RequestEffectRestorer restorer)
{
    public async Task<IResult> ReopenAsync(Guid id, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var row = await repository.LockForReopenAsync(connection, transaction, id, ct);
        if (row is null) return Results.NotFound(new ApiMessage("الطلب غير موجود."));
        if (!RequestWorkflow.CanReopen(row.Status))
            return Results.Conflict(new ApiMessage("لا يمكن إعادة هذا الطلب للمراجعة إلا بعد اعتماده."));
        if (row.RequestDate is { } date && await PayrollLocks.IsLockedAsync(connection, transaction, date, ct))
            return Results.Conflict(new ApiMessage("شهر الحضور مقفل للرواتب. افتح قفل الرواتب قبل إعادة الطلب للمراجعة."));

        await restorer.RestoreAsync(connection, transaction, row.EffectBefore, row.EffectAfter, ct);
        await repository.BackToPendingAsync(connection, transaction, id, ct);
        await RequestNotifications.ReopenForSupervisorsAsync(connection, transaction, id, row.CircleId, row.TeacherId, ct);
        await RequestNotifications.NotifyTeacherAsync(connection, transaction, row.TeacherId, id, "أُعيد طلبك للمراجعة",
            "تم إرجاع الطلب إلى قائمة المراجعة بعد عكس أثره السابق.", $"request-review:{id}", ct);
        await AdminRequestAudit.WriteAsync(connection, transaction, principal, "request.reopen", "attendance_request", id,
            JsonSerializer.Serialize(new { status = row.Status }), id, ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new RequestStatusReply(id, RequestStatus.Pending));
    }
}
