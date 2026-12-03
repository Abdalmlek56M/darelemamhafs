using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// DELETE /api/admin/trash/{id}: removes a trashed record for good, with the records that went with it. Money and historical records
/// (and any parent that still holds some) are refused: a correction there is a void or a reversal, never a delete.
/// </summary>
public sealed class TrashPurgeHandler(NpgsqlDataSource db)
{
    public async Task<IResult> PurgeAsync(Guid id, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            if (await TrashStore.LockOpenAsync(connection, tx, id, ct) is not { } item) return Results.NotFound();
            if (TrashRules.FinancialTypes.Contains(item.EntityType))
                return Results.Conflict(new ApiMessage("لا يمكن الحذف النهائي لسجل مالي أو تاريخي. استخدم إلغاءً أو قيدًا عكسيًا بدل الحذف."));
            if (!AuditedTables.Trash.TryGetValue(item.EntityType, out var table)) return Results.BadRequest(new ApiMessage("نوع السجل غير مدعوم."));
            if (!TrashRules.CanManage(principal, item.EntityType)) return Results.Forbid();
            if (await HasFinancialChildrenAsync(connection, tx, id, ct))
                return Results.Conflict(new ApiMessage("لا يمكن الحذف النهائي لسجل رئيسي له سجلات مالية أو تاريخية تابعة. استعد السجل أو أبقِه في سلة المهملات."));
            await PurgeChildrenAsync(connection, tx, id, ct);
            if (await TrashStore.DeleteTrashedAsync(connection, tx, table, item.EntityId, ct) == 0)
                return Results.Conflict(new ApiMessage("السجل غير موجود أو لم يُنقل إلى المهملات."));
            await TrashStore.MarkPurgedAsync(connection, tx, id, ct);
            var shown = TrashRules.CanReadFinance(principal) ? item.DisplayName : TrashRules.SafeDisplayName(item.EntityType);
            await AuditLogWriter.WriteAsync(connection, tx, AuditActor.IdOf(principal), principal.FindFirstValue("display_name") ?? AuditActor.UnknownName,
                "trash.purge", table, item.EntityId, afterJson: JsonSerializer.Serialize(new { displayName = shown, permanentlyDeleted = true }),
                requestPath: "/api/admin/trash/purge", httpMethod: "DELETE", canRestore: false, cancellationToken: ct);
            await tx.CommitAsync(ct);
            return Results.Ok(new TrashPurged(true, "تم الحذف النهائي."));
        }
        catch (PostgresException ex) when (ex.SqlState == "23503")
        {
            await tx.RollbackAsync(ct);
            return Results.Conflict(new ApiMessage("لا يمكن الحذف النهائي لأن السجل مرتبط ببيانات أخرى. استعد السجل أو عالج العلاقات أولًا."));
        }
    }

    /// <summary>A student, circle or teacher parent may own money children that went to the trash with it: they are never purged with it.</summary>
    private static async Task<bool> HasFinancialChildrenAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM trash_items WHERE parent_trash_id=@id AND restored_at IS NULL AND purged_at IS NULL AND entity_type = ANY(@types));", connection, tx);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.Add("types", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = TrashRules.FinancialTypes.ToArray();
        return (bool)(await command.ExecuteScalarAsync(ct) ?? false);
    }

    private static async Task PurgeChildrenAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid parentTrashId, CancellationToken ct)
    {
        foreach (var child in await TrashChildren.OpenInPurgeOrderAsync(connection, tx, parentTrashId, ct))
        {
            if (TrashRules.FinancialTypes.Contains(child.Type))
                throw new InvalidOperationException("لا يمكن الحذف النهائي لسجل مالي أو تاريخي تابع.");
            await TrashStore.DeleteTrashedAsync(connection, tx, child.Table, child.Id, ct);
            await TrashStore.MarkChildAsync(connection, tx, parentTrashId, child, purged: true, ct);
        }
    }
}
