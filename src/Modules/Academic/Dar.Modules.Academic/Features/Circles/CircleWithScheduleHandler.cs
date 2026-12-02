using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Permissions;
using Dar.Common.Validation;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Dar.Modules.Academic.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Features.Circles;

/// <summary>
/// POST /api/circles/with-schedule and PUT /api/circles/{id}/with-schedule: the circle and its weekly slots
/// in one transaction, so a failure leaves nothing half saved. Same checks, order and messages as the legacy API.
/// </summary>
public sealed class CircleWithScheduleHandler(
    NpgsqlDataSource db, CircleWriteRepository circles, CircleReadRepository reads, ScheduleDraftWriter drafts)
{
    public async Task<IResult> CreateAsync(CircleWithScheduleRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var refused = Preflight(request, principal);
        if (refused is not null) return refused;
        var (refusal, fee) = CircleFeeGate.ForCreate(principal, request.MonthlyFee);
        if (refusal is not null) return refusal;
        var code = string.IsNullOrWhiteSpace(request.CircleCode) ? RecordRules.NewCode("CIR") : request.CircleCode.Trim();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        try
        {
            var circleId = await circles.InsertAsync(conn, tx, request.AsCircle(), code, fee, ct);
            var saved = await drafts.InsertAsync(conn, tx, circleId, request.Slots ?? [], AuditActor.IdOf(principal), ct);
            await drafts.WriteCircleAuditAsync(conn, tx, AuditActor.IdOf(principal), "circle.create", circleId, request.Name, request.TeacherId, saved.Count, ct);
            await tx.CommitAsync(ct);
            var created = await reads.FindAsync(circleId, FinanceAccess.CanRead(principal), ct);
            return Results.Created($"/api/circles/{circleId}", new CircleWithScheduleResult(created, saved));
        }
        catch (PostgresException ex) when (CircleSaveConflicts.From(ex, CircleSaveKind.CreateWithSchedule) is not null)
        {
            await tx.RollbackAsync(ct);
            return CircleSaveConflicts.From(ex, CircleSaveKind.CreateWithSchedule)!;
        }
    }

    public async Task<IResult> UpdateAsync(Guid id, CircleWithScheduleRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var refused = Preflight(request, principal);
        if (refused is not null) return refused;
        var (refusal, fee) = CircleFeeGate.ForUpdate(principal, request.MonthlyFee);
        if (refusal is not null) return refusal;
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        try
        {
            if (!await circles.LockAsync(conn, tx, id, ct))
            {
                await tx.RollbackAsync(ct);
                return Results.NotFound(new { message = "الحلقة غير موجودة أو موجودة في المهملات." });
            }
            await circles.UpdateAsync(conn, tx, id, request.AsCircle(), fee, ct);
            var slots = request.Slots ?? [];
            if (slots.Count > 0) await circles.TrashLiveSlotsAsync(conn, tx, id, ct);
            var saved = await drafts.InsertAsync(conn, tx, id, slots, AuditActor.IdOf(principal), ct);
            await drafts.WriteCircleAuditAsync(conn, tx, AuditActor.IdOf(principal), "circle.update", id, request.Name, request.TeacherId, saved.Count, ct);
            await tx.CommitAsync(ct);
            var updated = await reads.FindAsync(id, FinanceAccess.CanRead(principal), ct);
            return Results.Ok(new CircleWithScheduleResult(updated, saved));
        }
        catch (PostgresException ex) when (CircleSaveConflicts.From(ex, CircleSaveKind.UpdateWithSchedule) is not null)
        {
            await tx.RollbackAsync(ct);
            return CircleSaveConflicts.From(ex, CircleSaveKind.UpdateWithSchedule)!;
        }
    }

    /// <summary>The checks both saves make first: form rules, slot rules, and the schedule.edit right when slots are sent.</summary>
    private static IResult? Preflight(CircleWithScheduleRequest request, ClaimsPrincipal principal)
    {
        var errors = CircleRules.Validate(request.AsCircle());
        if (errors is not null) return Results.ValidationProblem(errors);
        var slotErrors = CircleRules.ValidateDrafts(request.Slots, request.IsActive, request.TeacherId);
        if (slotErrors is not null) return Results.ValidationProblem(slotErrors);
        if (request.Slots is { Count: > 0 } && !principal.HasClaim("permission", "schedule.edit")) return Results.Forbid();
        return null;
    }
}
