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
        if (await TrashPayrollGuard.IsBlockedAsync(connection, tx, type, request.EntityId, ct, activeOnly: true)) return Results.Conflict(new ApiMessage(TrashRules.PayrollLockedMessage));
        if (!await TrashStore.SetTrashedAsync(connection, tx, table, request.EntityId, true, ct)) return Results.Conflict(new ApiMessage("السجل موجود بالفعل في سلة المهملات."));
        var after = await AuditSnapshotReader.ReadAsync(connection, tx, table, request.EntityId, ct) ?? snapshot;
        var trashId = Guid.NewGuid();
        var actor = AuditActor.IdOf(principal);
        var actorName = principal.FindFirstValue("display_name") ?? principal.Identity?.Name ?? AuditActor.UnknownName;
        await TrashStore.InsertAsync(connection, tx, trashId, type, request.EntityId, TrashRules.DisplayName(snapshot, table), snapshot, null, actor, actorName, retention, ct);
        await MoveChildrenAsync(connection, tx, type, request.EntityId, trashId, retention, actor, actorName, ct);
        await CleanupRelatedRuntimeStateAsync(connection, tx, type, request.EntityId, ct);
        await AuditLogWriter.WriteAsync(connection, tx, actor, actorName, "trash.move", table, request.EntityId,
            beforeJson: snapshot, afterJson: after, requestPath: "/api/admin/trash", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        await tx.CommitAsync(ct);
        return Results.Ok(new TrashMoved(trashId, request.EntityId, retention, "تم نقل السجل إلى سلة المهملات، ويمكن استعادته حتى تاريخ انتهاء الاحتفاظ."));
    }

    /// <summary>A teacher cannot go to the trash while a live circle still names her; records with active non-voided payments cannot be trashed (ADR-0005).</summary>
    private static async Task<string?> DependencyMessageAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string type, Guid id, CancellationToken ct)
    {
        if (type == "teacher")
        {
            await using var command = new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM circles WHERE teacher_id=@id AND is_trashed=FALSE)", connection, tx);
            command.Parameters.AddWithValue("id", id);
            return (bool)(await command.ExecuteScalarAsync(ct) ?? false)
                ? "لا يمكن نقل المعلمة إلى المهملات ما دامت مرتبطة بحلقة خارج المهملات. انقل الحلقة المرتبطة أولًا أو أعد إسنادها."
                : null;
        }
        if (type == "student")
        {
            await using var cmd = new NpgsqlCommand("""
                SELECT EXISTS(
                    SELECT 1 FROM payments p
                    JOIN monthly_charges mc ON mc.id = p.monthly_charge_id
                    JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
                    WHERE ce.student_id = @id AND p.is_trashed = FALSE AND p.voided_at IS NULL
                      AND mc.is_trashed = FALSE AND mc.voided_at IS NULL
                );
                """, connection, tx);
            cmd.Parameters.AddWithValue("id", id);
            return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false)
                ? "لا يمكن نقل الطالب إلى المهملات لوجود مدفوعات مالية نشطة مرتبطة به. استخدم الإيقاف أو الأرشفة بدل الحذف، أو ألغِ السجلات المالية (Void) أولًا."
                : null;
        }
        if (type == "circle")
        {
            await using var cmd = new NpgsqlCommand("""
                SELECT EXISTS(
                    SELECT 1 FROM payments p
                    JOIN monthly_charges mc ON mc.id = p.monthly_charge_id
                    JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
                    WHERE ce.circle_id = @id AND p.is_trashed = FALSE AND p.voided_at IS NULL
                      AND mc.is_trashed = FALSE AND mc.voided_at IS NULL
                );
                """, connection, tx);
            cmd.Parameters.AddWithValue("id", id);
            return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false)
                ? "لا يمكن نقل الحلقة إلى المهملات لوجود مدفوعات مالية نشطة مرتبطة بها. استخدم تعطيل الحلقة بدل الحذف، أو ألغِ السجلات المالية (Void) أولًا."
                : null;
        }
        if (type == "enrollment")
        {
            await using var cmd = new NpgsqlCommand("""
                SELECT EXISTS(
                    SELECT 1 FROM payments p
                    JOIN monthly_charges mc ON mc.id = p.monthly_charge_id
                    WHERE mc.enrollment_id = @id AND p.is_trashed = FALSE AND p.voided_at IS NULL
                      AND mc.is_trashed = FALSE AND mc.voided_at IS NULL
                );
                """, connection, tx);
            cmd.Parameters.AddWithValue("id", id);
            return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false)
                ? "لا يمكن نقل الالتحاق إلى المهملات لوجود مدفوعات مالية نشطة مرتبطة به. استخدم إنهاء الالتحاق بدل الحذف، أو ألغِ السجلات المالية (Void) أولًا."
                : null;
        }
        return null;
    }

    private static async Task CleanupRelatedRuntimeStateAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string type, Guid id, CancellationToken ct)
    {
        if (type == "circle")
        {
            await using (var closeRooms = new NpgsqlCommand(
                "UPDATE livekit_rooms SET status='ended', ended_at=now() WHERE circle_id=@id AND status='open';", connection, tx))
            {
                closeRooms.Parameters.AddWithValue("id", id);
                await closeRooms.ExecuteNonQueryAsync(ct);
            }
            await using (var closeReqs = new NpgsqlCommand(
                "UPDATE circle_join_requests SET status='rejected', review_note='تم نقل الحلقة إلى سلة المهملات', reviewed_at=now() WHERE circle_id=@id AND status='pending';", connection, tx))
            {
                closeReqs.Parameters.AddWithValue("id", id);
                await closeReqs.ExecuteNonQueryAsync(ct);
            }
        }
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
