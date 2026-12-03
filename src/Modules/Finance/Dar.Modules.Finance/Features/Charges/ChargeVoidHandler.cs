using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Npgsql;

namespace Dar.Modules.Finance.Features.Charges;

/// <summary>
/// POST /api/charges/{id}/void: cancel a charge that has no live payments. The row stays, marked void with the reason, who and when
/// (ADR-0005: no deletes); the database function checks the rules and the audit row is written in the same transaction.
/// Same checks, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class ChargeVoidHandler(NpgsqlDataSource db, MoneyVoidRepository repository)
{
    public async Task<IResult> VoidAsync(Guid id, VoidRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var actor = AuditActor.IdOrEmpty(principal);
        if (actor == Guid.Empty) return Results.Unauthorized();
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var outcome = await repository.RunAsync(connection, transaction, VoidTarget.Charge, id, actor, request.Reason, ct);
        if (outcome != VoidOutcome.Done)
        {
            await transaction.RollbackAsync(ct);
            return Refusal(outcome);
        }
        if (await repository.ReadChargeAsync(connection, transaction, id, ct) is not { } charge)
        {
            await transaction.RollbackAsync(ct);
            return FinanceReplies.NotFound("الاستحقاق غير موجود.");
        }
        await AuditLogWriter.WriteAsync(connection, transaction, actor, null, "charge.void", "monthly_charge", id,
            detailsJson: JsonSerializer.Serialize(new { amountDue = charge.AmountDue, voidReason = charge.Reason ?? request.Reason }), cancellationToken: ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new VoidedCharge(id, charge.VoidedAt, charge.Reason));
    }

    private static IResult Refusal(int outcome) => outcome switch
    {
        VoidOutcome.NotFound => FinanceReplies.NotFound("الاستحقاق غير موجود أو موجود في سلة المهملات."),
        VoidOutcome.AlreadyVoid => FinanceReplies.Conflict("الاستحقاق ملغي بالفعل."),
        VoidOutcome.HasLivePayments => FinanceReplies.Conflict("لا يمكن إلغاء استحقاق عليه دفعات سارية — ألغِ الدفعات أولًا."),
        _ => FinanceReplies.Problem("reason", "سبب الإلغاء مطلوب وبين 3 و500 حرف.")
    };
}
