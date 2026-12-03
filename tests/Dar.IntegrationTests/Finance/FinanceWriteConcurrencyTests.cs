using System.Security.Claims;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Features.Charges;
using Dar.Modules.Finance.Features.Payments;
using Dar.Modules.Finance.Persistence;
using Microsoft.AspNetCore.Http;
using Npgsql;
using static Dar.IntegrationTests.Finance.FinanceTestData;

namespace Dar.IntegrationTests.Finance;

/// <summary>
/// Wave 5 money writes under real concurrency on a disposable database: the same Idempotency-Key sent many times at once makes one
/// row, parallel payments can never overpay a charge, a charge or payment voided twice at once is voided once and its row stays
/// (ADR-0005), and an account without finance.read never sees an amount.
/// </summary>
public sealed class FinanceWriteConcurrencyTests
{
    private const int Parallel = 20;


    [Fact]
    public async Task Twenty_identical_charge_posts_make_one_charge_and_one_audit_row()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var seed = await SeedAsync(db, 100m);
        var key = "charge-" + Guid.NewGuid().ToString("N");
        var handler = new ChargeCreateHandler(db, new ChargeWriteRepository());
        var request = new ChargeWriteRequest(seed.EnrollmentId, "2031-03", 75.50m, null);

        var statuses = await Task.WhenAll(Enumerable.Range(0, Parallel).Select(_ => Task.Run(async () => Status(await handler.CreateAsync(request, Owner(), key, default)))));

        Assert.Equal(1, statuses.Count(s => s == 201));
        Assert.Equal(Parallel - 1, statuses.Count(s => s == 200));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM monthly_charges WHERE enrollment_id=@e AND billing_month=DATE '2031-03-01'", ("e", seed.EnrollmentId)));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM audit_log WHERE action_code='charge.create' AND details->>'idempotencyKey'=@k", ("k", key)));
    }

    [Fact]
    public async Task Twenty_identical_payment_posts_make_one_payment()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var seed = await SeedAsync(db, 100m);
        var key = "pay-" + Guid.NewGuid().ToString("N");
        var handler = Payments(db);
        var request = new PaymentWriteRequest(seed.ChargeId, 40m, null, "cash", null, null);

        var statuses = await Task.WhenAll(Enumerable.Range(0, Parallel).Select(_ => Task.Run(async () => Status(await handler.CreateAsync(request, Owner(), key, default)))));

        Assert.Equal(1, statuses.Count(s => s == 201));
        Assert.Equal(Parallel - 1, statuses.Count(s => s == 200));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM payments WHERE monthly_charge_id=@c", ("c", seed.ChargeId)));
    }

    [Fact]
    public async Task Parallel_payments_with_different_keys_never_overpay_the_charge()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var seed = await SeedAsync(db, 100m);
        var handler = Payments(db);
        var request = new PaymentWriteRequest(seed.ChargeId, 30m, null, "cash", null, null);

        var statuses = await Task.WhenAll(Enumerable.Range(0, Parallel).Select(i => Task.Run(async () => Status(await handler.CreateAsync(request, Owner(), "race-" + i + Guid.NewGuid().ToString("N"), default)))));

        Assert.Equal(3, statuses.Count(s => s == 201));
        Assert.Equal(Parallel - 3, statuses.Count(s => s == 409));
        Assert.Equal(90m, await SumAsync(db, "SELECT coalesce(sum(amount),0) FROM payments WHERE monthly_charge_id=@c", ("c", seed.ChargeId)));
    }

    [Fact]
    public async Task A_payment_voided_twenty_times_at_once_is_voided_once_and_the_row_stays()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var seed = await SeedAsync(db, 100m);
        var created = await Payments(db).CreateAsync(new PaymentWriteRequest(seed.ChargeId, 40m, null, "cash", null, null), Owner(), null, default);
        var paymentId = (Guid)(await ScalarAsync(db, "SELECT id FROM payments WHERE monthly_charge_id=@c", ("c", seed.ChargeId)))!;
        Assert.Equal(201, Status(created));
        var handler = new PaymentVoidHandler(db, new MoneyVoidRepository());

        var statuses = await Task.WhenAll(Enumerable.Range(0, Parallel).Select(_ => Task.Run(async () => Status(await handler.VoidAsync(paymentId, new VoidRequest("خطأ في الإدخال"), Owner(), default)))));

        Assert.Equal(1, statuses.Count(s => s == 200));
        Assert.Equal(Parallel - 1, statuses.Count(s => s == 409));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM payments WHERE id=@p AND voided_at IS NOT NULL", ("p", paymentId)));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM audit_log WHERE action_code='payment.void' AND entity_id=@p", ("p", paymentId)));
    }

    [Fact]
    public async Task An_account_without_finance_read_gets_a_null_amount_but_the_money_is_recorded()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var seed = await SeedAsync(db, 100m);

        var result = await Payments(db).CreateAsync(new PaymentWriteRequest(seed.ChargeId, 25m, null, "cash", null, null), Owner(withRead: false), null, default);

        Assert.Equal(201, Status(result));
        Assert.Null(((CreatedPayment)((IValueHttpResult)result).Value!).Amount);
        Assert.Equal(25m, await SumAsync(db, "SELECT coalesce(sum(amount),0) FROM payments WHERE monthly_charge_id=@c", ("c", seed.ChargeId)));
    }

    private static PaymentCreateHandler Payments(NpgsqlDataSource db) => new(db, new ChargeBalanceRepository(), new PaymentWriteRepository());

    private static int Status(IResult result) => (result as IStatusCodeHttpResult)?.StatusCode ?? 0;

    private static ClaimsPrincipal Owner(bool withRead = true) => new(new ClaimsIdentity(
        [new Claim(ClaimTypes.NameIdentifier, ActorId.ToString()), new Claim("permission", "finance.create"), new Claim("permission", "finance.void"),
         ..(withRead ? [new Claim("permission", "finance.read")] : Array.Empty<Claim>())], "test"));

    

    private static async Task<object?> ScalarAsync(NpgsqlDataSource db, string sql, params (string, object)[] parameters)
    {
        await using var command = db.CreateCommand(sql);
        foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
        return await command.ExecuteScalarAsync();
    }

    private static async Task<decimal> SumAsync(NpgsqlDataSource db, string sql, params (string, object)[] parameters) => (decimal)(await ScalarAsync(db, sql, parameters))!;
}
