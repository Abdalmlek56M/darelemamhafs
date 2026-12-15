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
/// POST /api/charges: one monthly charge for an enrollment that has an active day in the month. A repeat of the same
/// Idempotency-Key (a double tap, a retry) answers 200 with the charge the first request made instead of a second row; a
/// second charge for the same enrollment and month is a 409. The audit row is written in the same transaction as the money row.
/// Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class ChargeCreateHandler(NpgsqlDataSource db, ChargeWriteRepository repository)
{
    public async Task<IResult> CreateAsync(ChargeWriteRequest request, ClaimsPrincipal principal, string? key, CancellationToken ct)
    {
        if (request.EnrollmentId == Guid.Empty || !BillingMonth.TryParse(request.BillingMonth, out var month))
            return FinanceReplies.Problem("charge", "حدد الالتحاق والشهر الصحيح.");
        if (!Money.TryNormalizeNonNegativeCurrency(request.AmountDue, out var amountDue))
            return FinanceReplies.Problem("amountDue", "المبلغ يتجاوز الحد المسموح أو لا يمكن تمثيله بدقة منزلتين عشريتين.");

        await using var connection = await db.OpenConnectionAsync(ct);
        if (key is not null && await repository.FindByKeyAsync(connection, key, ct) is { } replay) return ReplayOrConflict(replay, request.EnrollmentId, principal);

        await using var transaction = await connection.BeginTransactionAsync(ct);
        try
        {
            if (await repository.InsertAsync(connection, transaction, request, month, amountDue, key, ct) is not { } id)
            {
                await transaction.RollbackAsync(ct);
                // A live enrollment with no active day in the month (paused, ended or not started yet) is not "missing".
                return await repository.EnrollmentIsLiveAsync(connection, request.EnrollmentId, ct)
                    ? FinanceReplies.Conflict("الطالب ليس له أي يوم نشط في هذا الشهر (متوقف أو منتهٍ أو يبدأ لاحقًا)، فلا يمكن إضافة استحقاق عليه.")
                    : FinanceReplies.NotFound("سجل الالتحاق غير موجود أو موجود في سلة المهملات.");
            }
            await AuditLogWriter.WriteAsync(connection, transaction, AuditActor.IdOrEmpty(principal), null, "charge.create", "monthly_charge", id,
                detailsJson: JsonSerializer.Serialize(new { enrollmentId = request.EnrollmentId, billingMonth = month, amountDue, idempotencyKey = key }),
                cancellationToken: ct);
            await transaction.CommitAsync(ct);
            var shown = FinanceAccess.CanRead(principal) ? amountDue : (decimal?)null;
            return Results.Created($"/api/charges/{id}", new CreatedCharge(id, request.EnrollmentId, month, shown, request.Note));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            await transaction.RollbackAsync(ct);
            if (key is not null && await repository.FindByKeyAsync(connection, key, ct) is { } existing) return ReplayOrConflict(existing, request.EnrollmentId, principal);
            return FinanceReplies.Conflict("تم تحديد الاستحقاق لهذا الطالب والحلقة في الشهر نفسه بالفعل.");
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            await transaction.RollbackAsync(ct);
            return FinanceReplies.NotFound("سجل الالتحاق غير موجود.");
        }
    }

    private static IResult ReplayOrConflict(CreatedCharge charge, Guid requestedEnrollmentId, ClaimsPrincipal principal) =>
        charge.EnrollmentId != requestedEnrollmentId
            ? FinanceReplies.Conflict("مفتاح عدم التكرار مستخدم مسبقًا لالتحاق آخر.")
            : Results.Ok(new ReplayedCharge(
                charge.Id, charge.EnrollmentId, charge.BillingMonth, FinanceAccess.CanRead(principal) ? charge.AmountDue : null, charge.Note));
}
