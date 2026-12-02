using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Requests;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Persistence;
using Npgsql;

namespace Dar.Modules.Attendance.Features.AdminRequests;

/// <summary>
/// PUT /api/admin/requests/{id} (change a pending request) and POST /api/admin/requests/{id}/delete (move a request that is not
/// approved to the trash and close its supervisor notification). Each locks the request first and leaves an audit row.
/// Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class AdminRequestEditHandler(NpgsqlDataSource db, AdminRequestRepository repository)
{
    public async Task<IResult> EditAsync(Guid id, AdminRequestEditRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Reason) || request.Reason.Trim().Length < 3)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["reason"] = ["اكتب سبب الطلب (3 أحرف على الأقل)."] });
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var status = await repository.LockStatusAsync(connection, transaction, id, ct);
        if (status is null) return NotFound();
        if (!RequestWorkflow.CanEdit(status))
            return Results.Conflict(new ApiMessage("لا يمكن تعديل الطلب بعد مراجعته. أعده للمراجعة أولًا إذا كان معتمدًا."));
        var reason = request.Reason.Trim();
        await repository.UpdatePendingAsync(connection, transaction, id, reason, request.Date, request.Payload, ct);
        await AdminRequestAudit.WriteAsync(connection, transaction, principal, "request.update", "attendance_request", id,
            JsonSerializer.Serialize(new { reason, date = request.Date }), id, ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new RequestStatusReply(id, RequestStatus.Pending));
    }

    public async Task<IResult> DeleteAsync(Guid id, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var status = await repository.LockStatusAsync(connection, transaction, id, ct);
        if (status is null) return NotFound();
        if (!RequestWorkflow.CanDelete(status))
            return Results.Conflict(new ApiMessage("أعد الطلب المعتمد للمراجعة أولًا قبل حذفه."));
        await repository.TrashAsync(connection, transaction, id, ct);
        await RequestNotifications.ResolveForSupervisorsAsync(connection, transaction, id, AuditActor.IdOf(principal), "تم حذف الطلب.", ct);
        await AdminRequestAudit.WriteAsync(connection, transaction, principal, "request.delete", "attendance_request", id,
            JsonSerializer.Serialize(new { previousStatus = status }), id, ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new RequestDeletedReply(id, true));
    }

    private static IResult NotFound() => Results.NotFound(new ApiMessage("الطلب غير موجود."));
}
