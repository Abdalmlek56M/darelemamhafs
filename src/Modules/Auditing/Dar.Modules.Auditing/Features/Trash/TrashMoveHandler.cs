using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// POST /api/admin/trash: moves one record, and the records that belong to it, to the trash with the retention of the school settings.
/// Money records are never deleted (they are voided), a teacher still on a live circle stays, and a locked payroll month blocks the move.
/// The snapshot, the trash rows and the audit row are written in one transaction. Same checks and Arabic messages as the legacy API.
/// </summary>
public sealed class TrashMoveHandler(NpgsqlDataSource db)
{
    public async Task<IResult> MoveAsync(TrashCreateRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!AuditedTables.Trash.TryGetValue(request.EntityType ?? "", out var table))
            return Results.BadRequest(new ApiMessage("نوع السجل غير مدعوم في سلة المهملات."));
        var type = request.EntityType!.ToLowerInvariant(); // legacy compared some rules case-sensitively; one lower-case name closes that gap
        if (!TrashRules.CanManage(principal, type)) return Results.Forbid();
        if (type.Equals("monthly-charge", StringComparison.OrdinalIgnoreCase) || type.Equals("payment", StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new ApiMessage("السجلات المالية لا تُحذف — استخدم الإلغاء (Void) بسبب موثق؛ يبقى السجل محفوظًا في السجل والتقارير."));
        var retention = await TrashStore.RetentionDaysAsync(db, ct);
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        var snapshot = await AuditSnapshotReader.ReadAsync(connection, tx, table, request.EntityId, ct);
        if (snapshot is null) return Results.NotFound(new ApiMessage("السجل غير موجود أو موجود بالفعل في سلة المهملات."));
        if (await DependencyMessageAsync(connection, tx, type, request.EntityId, ct) is { } dependency) return Results.Conflict(new ApiMessage(dependency));
        if (await TrashPayrollGuard.IsBlockedAsync(connection, tx, type, request.EntityId, ct)) return Results.Conflict(new ApiMessage(TrashRules.PayrollLockedMessage));
        if (!await TrashStore.SetTrashedAsync(connection, tx, table, request.EntityId, true, ct)) return Results.Conflict(new ApiMessage("السجل موجود بالفعل في سلة المهملات."));
        var after = await AuditSnapshotReader.ReadAsync(connection, tx, table, request.EntityId, ct) ?? snapshot;
        var trashId = Guid.NewGuid();
        var actor = AuditActor.IdOf(principal);
        var actorName = principal.FindFirstValue("display_name") ?? principal.Identity?.Name ?? AuditActor.UnknownName;
        await TrashStore.InsertAsync(connection, tx, trashId, type, request.EntityId, TrashRules.DisplayName(snapshot, table), snapshot, null, actor, actorName, retention, ct);
        await MoveChildrenAsync(connection, tx, type, request.EntityId, trashId, retention, actor, actorName, ct);
        await AuditLogWriter.WriteAsync(connection, tx, actor, actorName, "trash.move", table, request.EntityId,
            beforeJson: snapshot, afterJson: after, requestPath: "/api/admin/trash", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        await tx.CommitAsync(ct);
        return Results.Ok(new TrashMoved(trashId, request.EntityId, retention, "تم نقل السجل إلى سلة المهملات، ويمكن استعادته حتى تاريخ انتهاء الاحتفاظ."));
    }

    /// <summary>A teacher cannot go to the trash while a live circle still names her; circles and charges carry their records along.</summary>
    private static async Task<string?> DependencyMessageAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string type, Guid id, CancellationToken ct)
    {
        if (type != "teacher") return null;
        await using var command = new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM circles WHERE teacher_id=@id AND is_trashed=FALSE)", connection, tx);
        command.Parameters.AddWithValue("id", id);
        return (bool)(await command.ExecuteScalarAsync(ct) ?? false)
            ? "لا يمكن نقل المعلمة إلى المهملات ما دامت مرتبطة بحلقة خارج المهملات. انقل الحلقة المرتبطة أولًا أو أعد إسنادها."
            : null;
    }

    private static async Task MoveChildrenAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string parentType, Guid parentId, Guid parentTrashId,
        int retention, Guid? actor, string actorName, CancellationToken ct)
    {
        foreach (var child in await TrashChildren.OfParentAsync(connection, tx, parentType, parentId, ct))
        {
            if (!AuditedTables.Trash.ContainsKey(child.Type)) continue;
            if (await AuditSnapshotReader.ReadAsync(connection, tx, child.Table, child.Id, ct) is not { } snapshot) continue;
            if (!await TrashStore.SetTrashedAsync(connection, tx, child.Table, child.Id, true, ct)) continue;
            await TrashStore.InsertAsync(connection, tx, Guid.NewGuid(), child.Type, child.Id, TrashRules.DisplayName(snapshot, child.Table), snapshot, parentTrashId, actor, actorName, retention, ct);
        }
    }
}
