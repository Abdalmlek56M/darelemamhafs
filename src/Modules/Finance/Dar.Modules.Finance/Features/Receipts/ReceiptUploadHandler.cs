using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Media;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Persistence;
using Npgsql;

namespace Dar.Modules.Finance.Features.Receipts;

/// <summary>
/// POST /api/payments/with-receipt (finance.create): a payment and its receipt image in one multipart request. The image is checked
/// (type, size, magic bytes), stored as a content-addressed file and only its path, size and type go to the payment row. The charge row is
/// locked and the payment may not exceed what is owed. A repeat of the same Idempotency-Key answers 200 with the first payment. Same
/// order of checks, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class ReceiptUploadHandler(
    NpgsqlDataSource db, ChargeBalanceRepository balances, PaymentWriteRepository payments, ReceiptRepository receipts,
    IMediaFileStore media, IReceiptImageProcessor processor)
{
    public async Task<IResult> UploadAsync(HttpRequest http, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!http.HasFormContentType) return Results.BadRequest(new ApiMessage("ارفع الإيصال مع بيانات التحصيل في نموذج متعدد الأجزاء."));
        var form = await http.ReadFormAsync(ct);
        if (ReceiptForm.ChargeId(form) is not { } chargeId) return FinanceReplies.Problem("payment", ReceiptForm.InvalidPayment);
        var key = IdempotencyKey.Read(http);
        if (key is not null && await FindReplayAsync(key, principal, ct) is { } replay) return replay;
        if (!ReceiptForm.TryAmount(form, out var amount)) return FinanceReplies.Problem("payment", ReceiptForm.InvalidPayment);
        var (image, refusal) = await ReceiptForm.ReadImageAsync(form, ct);
        if (refusal is not null) return refusal;
        string method = form["method"].ToString(), reference = form["reference"].ToString(), note = form["note"].ToString();
        if (ReceiptForm.TextsAreTooLong(reference, note)) return FinanceReplies.Problem("note", "المرجع أو الملاحظات أطول من المسموح.");

        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        if (await balances.LockDueAsync(connection, transaction, chargeId, ct) is not { } due) return FinanceReplies.NotFound("الاستحقاق غير موجود.");
        var paid = await balances.SumPaidAsync(connection, transaction, chargeId, ct);
        if (Money.ExceedsOutstanding(amount, due, paid))
            return FinanceReplies.Conflict(FinanceAccess.CanRead(principal)
                ? $"المبلغ أكبر من المتبقي ({Money.RoundCurrency(due - paid):0.00}). سجّل مبلغًا مساويًا أو أقل من المتبقي."
                : "المبلغ يتجاوز المتبقي المسموح لهذا الاستحقاق.");

        var processed = await processor.ProcessAsync(image!.Content, image.ContentType, ct);
        if (!MediaContentTypes.MatchesDeclared(processed.Content, processed.ContentType)) return FinanceReplies.Problem("receipt", ReceiptForm.NotAnImage);
        MediaFileWriteResult stored;
        try { stored = await media.SaveReceiptAsync(processed.Content, processed.ContentType, ct); }
        catch (MediaSizeLimitExceededException) { return FinanceReplies.Problem("receipt", ReceiptForm.TooBig); }

        var id = Guid.NewGuid();
        var paidAt = DateTimeOffset.UtcNow; // the server clock, never the browser's paidAt
        var actor = AuditActor.IdOf(principal);
        try
        {
            await receipts.InsertAsync(connection, transaction, id, chargeId, amount, paidAt, method, reference, note, actor, key, image.FileName, stored, ct);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation && key is not null)
        {
            await transaction.RollbackAsync(ct);
            return await FindReplayAsync(key, principal, ct) ?? FinanceReplies.Conflict("تم تسجيل حركة التحصيل بالفعل.");
        }
        await AuditLogWriter.WriteAsync(connection, transaction, actor, null, "payment.create_with_receipt", "payment", id,
            detailsJson: JsonSerializer.Serialize(new { chargeId, amount, receiptFileName = image.FileName }), cancellationToken: ct);
        await transaction.CommitAsync(ct);
        return Results.Created($"/api/payments/{id}", new PaymentWithReceipt(id, chargeId, FinanceAccess.CanRead(principal) ? amount : null, paidAt, method, reference, note, true));
    }

    private async Task<IResult?> FindReplayAsync(string key, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        if (await payments.FindByKeyAsync(connection, key, ct) is not { } p) return null;
        return Results.Ok(new ReplayedPayment(p.Id, p.MonthlyChargeId, FinanceAccess.CanRead(principal) ? p.Amount : null, p.PaidAt, p.Method, p.Reference, p.Note));
    }
}
