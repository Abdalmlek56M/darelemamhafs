using System.Globalization;
using Dar.Common.Media;
using Microsoft.AspNetCore.Http;

namespace Dar.Modules.Finance.Features.Receipts;

/// <summary>Reads and checks the multipart form of POST /api/payments/with-receipt, with the legacy order of checks and Arabic messages.</summary>
public static class ReceiptForm
{
    public const string InvalidPayment = "حدد الاستحقاق ومبلغًا صحيحًا أكبر من صفر وبحد أقصى 9,999,999,999.99 ج.م.";
    public const string TooBig = "حجم الصورة أكبر من 8 ميجابايت.";
    public const string NotAnImage = "محتوى الملف لا يطابق صيغة الصورة المعلنة. اختر ملف صورة صحيحًا.";
    private static readonly string[] AllowedTypes = [MediaContentTypes.Jpeg, MediaContentTypes.Png, MediaContentTypes.WebP];

    public static Guid? ChargeId(IFormCollection form) => Guid.TryParse(form["monthlyChargeId"], out var id) && id != Guid.Empty ? id : null;

    public static bool TryAmount(IFormCollection form, out decimal amount)
    {
        amount = 0;
        return decimal.TryParse(form["amount"], NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed) && Dar.Common.Domain.Money.TryNormalizePaymentAmount(parsed, out amount);
    }

    /// <summary>The checked image, or the refusal to send.</summary>
    public static async Task<(ReceiptImage? Image, IResult? Refusal)> ReadImageAsync(IFormCollection form, CancellationToken ct)
    {
        var file = form.Files.GetFile("receipt");
        if (file is null || file.Length == 0) return (null, FinanceReplies.Problem("receipt", "اختر صورة إيصال قبل الحفظ."));
        if (file.Length > MediaOptions.DefaultMaxReceiptBytes) return (null, FinanceReplies.Problem("receipt", TooBig));
        var contentType = file.ContentType.ToLowerInvariant();
        if (!AllowedTypes.Contains(contentType)) return (null, FinanceReplies.Problem("receipt", "الصيغ المسموحة هي JPG وPNG وWebP فقط."));
        var bytes = new byte[checked((int)file.Length)];
        await using (var stream = file.OpenReadStream()) await stream.ReadExactlyAsync(bytes, ct);
        return MediaContentTypes.MatchesDeclared(bytes, contentType)
            ? (new ReceiptImage(Path.GetFileName(file.FileName), bytes, contentType), null)
            : (null, FinanceReplies.Problem("receipt", NotAnImage));
    }

    public static bool TextsAreTooLong(string? reference, string? note) => reference?.Length > 120 || note?.Length > 5000;
}
