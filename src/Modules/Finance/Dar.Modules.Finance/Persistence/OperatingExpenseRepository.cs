using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Common.Persistence;
using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>Operating expenses: the list of a month (scoped to the circles of the account) and the insert and update statements. SQL moved unchanged from the legacy API.</summary>
public sealed class OperatingExpenseRepository(NpgsqlDataSource dataSource)
{
    private const string ListQuery = """
        SELECT e.id,e.expense_date,e.category,e.description,e.amount,e.circle_id,c.name,e.note,e.created_at,
               COUNT(*) OVER() AS total
        FROM operating_expenses e LEFT JOIN circles c ON c.id=e.circle_id
        WHERE e.expense_date>=@from AND e.expense_date<@to AND e.is_trashed=FALSE AND (e.circle_id IS NULL OR COALESCE(c.is_trashed,FALSE)=FALSE)
          AND {{CIRCLE:e.circle_id}}
        ORDER BY e.expense_date DESC,e.created_at DESC,e.id
        """;

    public async Task<(List<OperatingExpenseRow> Rows, long Total)> ListAsync(
        ClaimsPrincipal principal, DateOnly month, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var command = await ScopeSql.CommandAsync(dataSource, principal, paged ? ListQuery + " LIMIT @take OFFSET @skip" : ListQuery, ct);
        command.Parameters.AddWithValue("from", month);
        command.Parameters.AddWithValue("to", month.AddMonths(1));
        if (paged) PagedRows.BindPage(command, paging);
        return await PagedRows.ReadAsync(command, paged, reader => new OperatingExpenseRow(
            reader.GetGuid(0), reader.GetFieldValue<DateOnly>(1), reader.GetString(2), reader.GetString(3), reader.GetDecimal(4),
            reader.IsDBNull(5) ? null : reader.GetGuid(5), reader.IsDBNull(6) ? null : reader.GetString(6),
            reader.IsDBNull(7) ? null : reader.GetString(7), reader.GetFieldValue<DateTimeOffset>(8)), ct);
    }

    public async Task<CreatedOperatingExpense> InsertAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, OperatingExpenseWriteRequest request, Guid actor, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            INSERT INTO operating_expenses(expense_date,category,description,amount,circle_id,note,recorded_by)
            VALUES(@date,@category,@description,@amount,@circle,@note,@actor)
            RETURNING id,created_at;
            """, connection, transaction);
        Bind(command, request, actor);
        await using var reader = await command.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        return new CreatedOperatingExpense(reader.GetGuid(0), reader.GetFieldValue<DateTimeOffset>(1));
    }

    /// <summary>Changes a live expense; false when there is none.</summary>
    public async Task<bool> UpdateAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, OperatingExpenseWriteRequest request, Guid actor, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            UPDATE operating_expenses SET expense_date=@date,category=@category,description=@description,amount=@amount,circle_id=@circle,note=@note,updated_by=@actor,updated_at=now()
            WHERE id=@id AND is_trashed=FALSE RETURNING id;
            """, connection, transaction);
        Bind(command, request, actor);
        command.Parameters.AddWithValue("id", id);
        return await command.ExecuteScalarAsync(ct) is not null;
    }

    private static void Bind(NpgsqlCommand command, OperatingExpenseWriteRequest request, Guid actor)
    {
        command.Parameters.AddWithValue("date", request.ExpenseDate);
        command.Parameters.AddWithValue("category", request.Category.Trim());
        command.Parameters.AddWithValue("description", request.Description.Trim());
        command.Parameters.AddWithValue("amount", request.Amount);
        command.AddNullableGuid("circle", request.CircleId);
        command.AddNullableText("note", request.Note);
        command.Parameters.AddWithValue("actor", actor);
    }
}
