using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Domain;
using Dar.Modules.Finance.Persistence;
using Npgsql;

namespace Dar.Modules.Finance.Features.Expenses;

/// <summary>
/// POST /api/advertising-expenses and PUT /api/advertising-expenses/{id}: a daily advertising cost over a run of days in one circle.
/// The total is computed by the database. An edit locks the run, stores the old and the new values in the audit row (same
/// transaction) and refuses a missing run or circle. Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class AdvertisingExpenseHandler(NpgsqlDataSource db, AdvertisingExpenseRepository repository)
{
    public async Task<IResult> CreateAsync(AdvertisingExpenseWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (ExpenseRules.CheckAdvertising(request, out var dailyCost) is { } refused) return refused;
        try
        {
            return await repository.InsertAsync(request, dailyCost, AuditActor.IdOrEmpty(principal), ct) is { } created
                ? Results.Created("/api/advertising-expenses", created with { TotalAmount = FinanceAccess.CanRead(principal) ? created.TotalAmount : null })
                : FinanceReplies.NotFound("الحلقة المحددة غير موجودة.");
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            return FinanceReplies.Conflict("تعذر ربط المصروف بالحلقة المحددة.");
        }
    }

    public async Task<IResult> UpdateAsync(Guid id, AdvertisingExpenseWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (ExpenseRules.CheckAdvertising(request, out var dailyCost) is { } refused) return refused;
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        if (await repository.LockAsync(connection, transaction, id, ct) is not { } old)
            return FinanceReplies.NotFound("مصروف الإعلان غير موجود أو موجود في سلة المهملات.");
        var platform = string.IsNullOrWhiteSpace(request.Platform) ? null : request.Platform.Trim();
        var note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
        if (await repository.UpdateAsync(connection, transaction, id, request, platform, note, dailyCost, ct) is not { } saved)
            return FinanceReplies.NotFound("الحلقة المحددة غير موجودة أو موجودة في سلة المهملات.");

        await AuditLogWriter.WriteAsync(connection, transaction, AuditActor.IdOrEmpty(principal), null, "advertising.update", "advertising_expense", id,
            detailsJson: JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["old"] = new { circleId = old.CircleId, platform = old.Platform, startDate = old.StartDate, daysCount = old.DaysCount, dailyCost = old.DailyCost, totalAmount = old.TotalAmount, note = old.Note },
                ["new"] = new { circleId = saved.CircleId, platform, startDate = request.StartDate, daysCount = request.DaysCount, dailyCost, totalAmount = saved.TotalAmount, note }
            }),
            cancellationToken: ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new UpdatedAdvertisingExpense(id, saved.CircleId, platform, request.StartDate, request.DaysCount, dailyCost, saved.TotalAmount, note));
    }
}
