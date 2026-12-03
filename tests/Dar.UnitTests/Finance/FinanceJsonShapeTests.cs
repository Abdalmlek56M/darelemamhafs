using System.Text.Json;
using Dar.Modules.Finance.Contracts;

namespace Dar.UnitTests.Finance;

/// <summary>The money answers keep the JSON the legacy API sent: property names, order, nulls and the replayed flag (the screens and the parity goldens read them).</summary>
public sealed class FinanceJsonShapeTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly Guid A = Guid.Parse("11111111-1111-4111-8111-111111111111");
    private static readonly Guid B = Guid.Parse("22222222-2222-4222-8222-222222222222");
    private static readonly DateTimeOffset At = new(2026, 1, 10, 9, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_created_charge_has_no_replayed_key_and_a_replayed_one_ends_with_it()
    {
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","enrollmentId":"22222222-2222-4222-8222-222222222222","billingMonth":"2026-01-01","amountDue":200.50,"note":"x"}""",
            JsonSerializer.Serialize(new CreatedCharge(A, B, new DateOnly(2026, 1, 1), 200.50m, "x"), Web));
        Assert.EndsWith(""","note":"x","replayed":true}""", JsonSerializer.Serialize(new ReplayedCharge(A, B, new DateOnly(2026, 1, 1), 200.50m, "x"), Web));
    }

    [Fact]
    public void A_hidden_amount_is_a_null_not_a_missing_key()
    {
        Assert.Contains("\"amountDue\":null", JsonSerializer.Serialize(new CreatedCharge(A, B, new DateOnly(2026, 1, 1), null, null), Web));
        Assert.Contains("\"amount\":null", JsonSerializer.Serialize(new CreatedPayment(A, B, null, At, null, null, null), Web));
        Assert.Contains("\"totalAmount\":null", JsonSerializer.Serialize(new CreatedAdvertisingExpense(A, null), Web));
    }

    // The JSON encoder writes Arabic as backslash-u escapes (char 92, built here so no editor turns them back into letters).
    private static readonly string EscapedArabic = string.Concat(new[] { "062E", "0637", "0623" }.Select(h => (char)92 + "u" + h));

    [Fact]
    public void Payment_answers_keep_their_order()
    {
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","monthlyChargeId":"22222222-2222-4222-8222-222222222222","amount":120.00,"paidAt":"2026-01-10T09:00:00+00:00","method":"cash","reference":null,"note":null}""",
            JsonSerializer.Serialize(new CreatedPayment(A, B, 120.00m, At, "cash", null, null), Web));
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","monthlyChargeId":"22222222-2222-4222-8222-222222222222","voidedAt":"2026-01-10T09:00:00+00:00","voidReason":"ESC"}""".Replace("ESC", EscapedArabic),
            JsonSerializer.Serialize(new VoidedPayment(A, B, At, "خطأ"), Web));
    }

    [Fact]
    public void Expense_answers_use_the_legacy_property_names()
    {
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","updated":true}""", JsonSerializer.Serialize(new UpdatedOperatingExpense(A, true), Web));
        var row = JsonSerializer.Serialize(new AdvertisingExpenseRow(A, B, "c", null, new DateOnly(2026, 1, 10), 5, 10.50m, 52.50m, 5, 52.50m, null, At), Web);
        Assert.StartsWith("""{"id":"11111111-1111-4111-8111-111111111111","circleId":"22222222-2222-4222-8222-222222222222","circleName":"c","platform":null,"startDate":"2026-01-10","daysCount":5,"dailyCost":10.50,"totalAmount":52.50,"overlapDays":5,"monthAmount":52.50,"note":null,"createdAt":""", row);
    }
}
