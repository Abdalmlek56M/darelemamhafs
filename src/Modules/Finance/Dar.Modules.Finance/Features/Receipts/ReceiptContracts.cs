namespace Dar.Modules.Finance.Features.Receipts;

/// <summary>The payment POST /api/payments/with-receipt recorded. The amount needs finance.read; method, reference and note are the form texts as sent.</summary>
public sealed record PaymentWithReceipt(
    Guid Id, Guid MonthlyChargeId, decimal? Amount, DateTimeOffset PaidAt, string? Method, string? Reference, string? Note, bool HasReceipt);

/// <summary>The receipt image of an upload after its checks (declared type, size and the magic bytes all agree).</summary>
public sealed record ReceiptImage(string FileName, byte[] Content, string ContentType);

/// <summary>How the receipt of a payment is stored: a file path, the old database bytes, or both.</summary>
public sealed record StoredReceipt(string? FilePath, string? ContentType, bool HasLegacyBytes, string FileName);
