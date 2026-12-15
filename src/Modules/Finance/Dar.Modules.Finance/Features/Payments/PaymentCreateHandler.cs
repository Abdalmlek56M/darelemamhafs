using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Npgsql;

namespace Dar.Modules.Finance.Features.Payments;

/// <summary>
/// POST /api/payments: record money received against an open charge. The server clock sets the time, never the browser. The charge
/// row is locked, then the payment may not exceed what is still owed, so two payments sent at once cannot together overpay. A repeat
/// of the same Idempotency-Key answers 200 with the payment the first request recorded, also when the repeat only reached the lock
/// after the first had committed. Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class PaymentCreateHandler(NpgsqlDataSource db, ChargeBalanceRepository balances, PaymentWriteRepository repository)
{
    private const string InvalidAmount = "حدد الاستحقاق واكتب مبلغًا صحيحًا أكبر من صفر وبحد أقصى 9,999,999,999.99 ج.م.";

    public async Task<IResult> CreateAsync(PaymentWriteRequest request, ClaimsPrincipal principal, string? key, CancellationToken ct)
    {
        if (request.MonthlyChargeId == Guid.Empty || !Money.TryNormalizePaymentAmount(request.Amount, out var amount))
            return FinanceReplies.Problem("amount", InvalidAmount);

        await using var connection = await db.OpenConnectionAsync(ct);
        if (key is not null && await repository.FindByKeyAsync(connection, key, ct) is { } replay) return ReplayOrConflict(replay, request.MonthlyChargeId, principal);

        await using var transaction = await connection.BeginTransactionAsync(ct);
        try
        {
            if (await balances.LockDueAsync(connection, transaction, request.MonthlyChargeId, ct) is not { } due)
                return FinanceReplies.NotFound("الاستحقاق غير موجود.");
            // The first request may have committed while this one waited for the lock: answer it again, record nothing.
            if (key is not null && await repository.FindByKeyAsync(connection, key, ct) is { } committed) return ReplayOrConflict(committed, request.MonthlyChargeId, principal);
            var paid = await balances.SumPaidAsync(connection, transaction, request.MonthlyChargeId, ct);
            if (Money.ExceedsOutstanding(amount, due, paid))
                return FinanceReplies.Conflict(FinanceAccess.CanRead(principal)
                    ? $"المبلغ أكبر من المتبقي ({Money.RoundCurrency(due - paid):0.00}). سجّل مبلغًا مساويًا أو أقل من المتبقي."
                    : "المبلغ يتجاوز المتبقي المسموح لهذا الاستحقاق.");

            var id = Guid.NewGuid();
            var paidAt = DateTimeOffset.UtcNow;
            var actor = AuditActor.IdOrEmpty(principal);
            await repository.InsertAsync(connection, transaction, id, request, amount, paidAt, actor, key, ct);
            await AuditLogWriter.WriteAsync(connection, transaction, actor, null, "payment.create", "payment", id,
                detailsJson: JsonSerializer.Serialize(new { monthlyChargeId = request.MonthlyChargeId, amount, idempotencyKey = key }),
                cancellationToken: ct);
            await transaction.CommitAsync(ct);
            var shown = FinanceAccess.CanRead(principal) ? amount : (decimal?)null;
            return Results.Created($"/api/payments/{id}", new CreatedPayment(id, request.MonthlyChargeId, shown, paidAt, request.Method, request.Reference, request.Note));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation && key is not null)
        {
            await transaction.RollbackAsync(ct);
            var existing = await repository.FindByKeyAsync(connection, key, ct);
            if (existing is null) throw;
            return ReplayOrConflict(existing, request.MonthlyChargeId, principal);
        }
    }

    private static IResult ReplayOrConflict(CreatedPayment payment, Guid requestedChargeId, ClaimsPrincipal principal) =>
        payment.MonthlyChargeId != requestedChargeId
            ? FinanceReplies.Conflict("مفتاح عدم التكرار مستخدم مسبقًا لاستحقاق آخر.")
            : Results.Ok(new ReplayedPayment(
                payment.Id, payment.MonthlyChargeId, FinanceAccess.CanRead(principal) ? payment.Amount : null, payment.PaidAt,
                payment.Method, payment.Reference, payment.Note));
}
