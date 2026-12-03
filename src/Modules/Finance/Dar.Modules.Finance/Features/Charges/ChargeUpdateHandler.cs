using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Npgsql;

namespace Dar.Modules.Finance.Features.Charges;

/// <summary>
/// PUT /api/charges/{id}: change the amount and note of an open charge. The charge row is locked first and the amount may not fall
/// below what was already collected, so a payment arriving at the same moment cannot leave a charge smaller than its payments.
/// Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class ChargeUpdateHandler(NpgsqlDataSource db, ChargeBalanceRepository balances, ChargeWriteRepository repository)
{
    public async Task<IResult> UpdateAsync(Guid id, ChargeUpdateRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!Money.TryNormalizeNonNegativeCurrency(request.AmountDue, out var amountDue))
            return FinanceReplies.Problem("amountDue", "المبلغ يتجاوز الحد المسموح أو لا يمكن تمثيله بدقة منزلتين عشريتين.");
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        if (await balances.LockDueAsync(connection, transaction, id, ct) is null) return FinanceReplies.NotFound("الاستحقاق غير موجود.");
        var paid = await balances.SumPaidAsync(connection, transaction, id, ct);
        if (amountDue < paid)
            return FinanceReplies.Conflict(FinanceAccess.CanRead(principal)
                ? $"لا يمكن أن يقل الاستحقاق عن المبلغ المحصل بالفعل ({paid:0.00} ج.م)."
                : "لا يمكن تخفيض الاستحقاق عن قيمة التحصيل المسجل.");
        if (await repository.UpdateAsync(connection, transaction, id, amountDue, request.Note, ct) is not { } saved) return Results.NotFound();
        await AuditLogWriter.WriteAsync(connection, transaction, AuditActor.IdOrEmpty(principal), null, "charge.update", "monthly_charge", id,
            detailsJson: JsonSerializer.Serialize(new { amountDue, amountPaid = paid }), cancellationToken: ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new UpdatedCharge(id, FinanceAccess.CanRead(principal) ? saved.AmountDue : null, saved.Note));
    }
}
