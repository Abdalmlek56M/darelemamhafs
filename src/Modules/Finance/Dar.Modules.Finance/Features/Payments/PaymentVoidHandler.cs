using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Npgsql;

namespace Dar.Modules.Finance.Features.Payments;

/// <summary>
/// POST /api/payments/{id}/void: cancel a recorded payment. The row stays, marked void with the reason, who and when (ADR-0005: no
/// deletes); the database function checks the rules (including that the enrollment period of the student is still open) and the
/// audit row is written in the same transaction. Same checks, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class PaymentVoidHandler(NpgsqlDataSource db, MoneyVoidRepository repository)
{
    public async Task<IResult> VoidAsync(Guid id, VoidRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var actor = AuditActor.IdOrEmpty(principal);
        if (actor == Guid.Empty) return Results.Unauthorized();
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var outcome = await repository.RunAsync(connection, transaction, VoidTarget.Payment, id, actor, request.Reason, ct);
        if (outcome != VoidOutcome.Done)
        {
            await transaction.RollbackAsync(ct);
            return Refusal(outcome);
        }
        if (await repository.ReadPaymentAsync(connection, transaction, id, ct) is not { } payment)
        {
            await transaction.RollbackAsync(ct);
            return FinanceReplies.NotFound("حركة التحصيل غير موجودة.");
        }
        await AuditLogWriter.WriteAsync(connection, transaction, actor, null, "payment.void", "payment", id,
            detailsJson: JsonSerializer.Serialize(new { chargeId = payment.ChargeId, amount = payment.Amount, voidReason = payment.Reason ?? request.Reason }),
            cancellationToken: ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new VoidedPayment(id, payment.ChargeId, payment.VoidedAt, payment.Reason));
    }

    private static IResult Refusal(int outcome) => outcome switch
    {
        VoidOutcome.NotFound => FinanceReplies.NotFound("حركة التحصيل غير موجودة أو موجودة في سلة المهملات."),
        VoidOutcome.AlreadyVoid => FinanceReplies.Conflict("حركة التحصيل ملغاة بالفعل."),
        VoidOutcome.PeriodOver => FinanceReplies.Conflict("لا يمكن إلغاء الدفعة لأن فترة اشتراك الطالب انتهت أو الاشتراك غير نشط. لن يتغير أي سجل مالي."),
        _ => FinanceReplies.Problem("reason", "سبب الإلغاء مطلوب وبين 3 و500 حرف.")
    };
}
