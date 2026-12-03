using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// POST /api/admin/trash/{id}/restore: brings a record back together with the records that went with it. A child cannot be restored
/// before its parent, a locked payroll month blocks it, and an overlap of the teacher's schedule refuses it (nothing is half-restored).
/// </summary>
public sealed class TrashRestoreHandler(NpgsqlDataSource db)
{
    public async Task<IResult> RestoreAsync(Guid id, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            if (await TrashStore.LockOpenAsync(connection, tx, id, ct) is not { } item) return Results.NotFound();
            if (item.ParentTrashId is Guid parent && await TrashStore.ParentIsOpenAsync(connection, tx, parent, ct))
                return Results.Conflict(new ApiMessage("استعد السجل الرئيسي أولاً؛ ستُستعاد السجلات التابعة معه تلقائيًا."));
            if (!AuditedTables.Trash.TryGetValue(item.EntityType, out var table)) return Results.BadRequest(new ApiMessage("نوع السجل غير مدعوم."));
            if (!TrashRules.CanManage(principal, item.EntityType)) return Results.Forbid();
            if (await TrashPayrollGuard.IsBlockedAsync(connection, tx, item.EntityType, item.EntityId, ct)) return Results.Conflict(new ApiMessage(TrashRules.PayrollLockedMessage));
            if (!await TrashStore.SetTrashedAsync(connection, tx, table, item.EntityId, false, ct)) return Results.Conflict(new ApiMessage("السجل غير موجود أو لا يمكن استعادته."));
            await TrashStore.MarkRestoredAsync(connection, tx, id, ct);
            await RestoreChildrenAsync(connection, tx, id, ct);
            var shown = TrashRules.CanReadFinance(principal) ? item.DisplayName : TrashRules.SafeDisplayName(item.EntityType);
            await AuditLogWriter.WriteAsync(connection, tx, AuditActor.IdOf(principal), principal.FindFirstValue("display_name") ?? AuditActor.UnknownName,
                "trash.restore", table, item.EntityId, afterJson: JsonSerializer.Serialize(new { restored = true, displayName = shown }),
                requestPath: "/api/admin/trash/restore", httpMethod: "POST", canRestore: false, cancellationToken: ct);
            await tx.CommitAsync(ct);
            return Results.Ok(new TrashRestored(true, "تمت استعادة السجل."));
        }
        catch (PostgresException ex) when (ex.SqlState == "23514" && ex.ConstraintName == "ck_teacher_schedule_no_overlap")
        {
            await tx.RollbackAsync(ct);
            return Results.Conflict(new ApiMessage("لا يمكن استعادة الحلقة أو الموعد؛ ستؤدي الاستعادة إلى تداخل مواعيد المعلمة. راجع جدولها ثم أعد المحاولة."));
        }
    }

    private static async Task RestoreChildrenAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid parentTrashId, CancellationToken ct)
    {
        foreach (var child in await TrashChildren.OpenInRestoreOrderAsync(connection, tx, parentTrashId, ct))
        {
            await TrashStore.SetTrashedAsync(connection, tx, child.Table, child.Id, false, ct);
            await TrashStore.MarkChildAsync(connection, tx, parentTrashId, child, purged: false, ct);
        }
    }
}
