using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Modules.Finance.Contracts;
using Dar.Modules.Finance.Domain;
using Dar.Modules.Finance.Persistence;
using Npgsql;

namespace Dar.Modules.Finance.Features.Expenses;

/// <summary>
/// POST /api/operating-expenses and PUT /api/operating-expenses/{id}: record or correct a running cost (rent, supplies, ...). The
/// amount is rounded to two decimals and the audit row is written in the same transaction as the expense. Same checks, order,
/// statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class OperatingExpenseHandler(NpgsqlDataSource db, OperatingExpenseRepository repository)
{
    private const string CircleGone = "الحلقة المرتبطة بالمصروف غير موجودة؛ حدّث القائمة ثم أعد المحاولة.";

    public async Task<IResult> CreateAsync(OperatingExpenseWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (Prepare(request, out var checkedRequest) is { } refused) return refused;
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        try
        {
            var actor = AuditActor.IdOrEmpty(principal);
            var created = await repository.InsertAsync(connection, transaction, checkedRequest, actor, ct);
            await AuditAsync(connection, transaction, "operating_expense.create", created.Id, request, checkedRequest.Amount, actor, ct);
            await transaction.CommitAsync(ct);
            return Results.Created($"/api/operating-expenses/{created.Id}", created);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            await transaction.RollbackAsync(ct);
            return FinanceReplies.Conflict(CircleGone);
        }
    }

    public async Task<IResult> UpdateAsync(Guid id, OperatingExpenseWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (Prepare(request, out var checkedRequest) is { } refused) return refused;
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        try
        {
            var actor = AuditActor.IdOrEmpty(principal);
            if (!await repository.UpdateAsync(connection, transaction, id, checkedRequest, actor, ct)) return FinanceReplies.NotFound("المصروف غير موجود.");
            await AuditAsync(connection, transaction, "operating_expense.update", id, request, checkedRequest.Amount, actor, ct);
            await transaction.CommitAsync(ct);
            return Results.Ok(new UpdatedOperatingExpense(id, true));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            await transaction.RollbackAsync(ct);
            return FinanceReplies.Conflict(CircleGone);
        }
    }

    /// <summary>The request with its amount rounded, or the 400 answer for an amount or field that is not acceptable.</summary>
    private static IResult? Prepare(OperatingExpenseWriteRequest request, out OperatingExpenseWriteRequest normalized)
    {
        normalized = request;
        if (ExpenseRules.NormalizeOperatingAmount(request.Amount, out var amount) is { } badAmount) return badAmount;
        normalized = request with { Amount = amount };
        return ExpenseRules.CheckOperating(normalized);
    }

    private static Task AuditAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, string action, Guid id, OperatingExpenseWriteRequest request, decimal amount, Guid actor, CancellationToken ct) =>
        AuditLogWriter.WriteAsync(connection, transaction, actor, null, action, "operating_expense", id,
            detailsJson: JsonSerializer.Serialize(new
            {
                category = request.Category.Trim(),
                description = request.Description.Trim(),
                amount,
                expenseDate = request.ExpenseDate,
                circleId = request.CircleId
            }),
            cancellationToken: ct);
}
