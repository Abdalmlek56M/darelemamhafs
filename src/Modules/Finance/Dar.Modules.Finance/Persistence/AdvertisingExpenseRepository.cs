using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Common.Persistence;
using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>An advertising run as it was stored (for the audit row of an edit).</summary>
public sealed record StoredAdvertisingExpense(
    Guid CircleId, string? Platform, DateOnly StartDate, int DaysCount, decimal DailyCost, decimal TotalAmount, string? Note);

/// <summary>Advertising expenses: the list of a month (scoped to the circles of the account) and the insert and update statements. SQL moved unchanged from the legacy API.</summary>
public sealed class AdvertisingExpenseRepository(NpgsqlDataSource dataSource)
{
    private const string ListQuery = """
        SELECT a.id,a.circle_id,c.name,a.platform,a.start_date,a.days_count,a.daily_cost,a.total_amount,
               period_calc.overlap_days,(a.daily_cost * period_calc.overlap_days) AS month_amount,a.note,a.created_at,
               COUNT(*) OVER() AS total
        FROM advertising_expenses a JOIN circles c ON c.id=a.circle_id
        CROSS JOIN LATERAL (
            SELECT GREATEST(0, LEAST(a.start_date + (a.days_count - 1), @to - 1) - GREATEST(a.start_date, @from) + 1) AS overlap_days
        ) period_calc
        WHERE a.start_date<@to AND (a.start_date + a.days_count - 1)>=@from AND a.is_trashed=FALSE AND c.is_trashed=FALSE
          AND {{CIRCLE:a.circle_id}}
        ORDER BY a.start_date DESC,a.created_at DESC,a.id
        """;

    public async Task<(List<AdvertisingExpenseRow> Rows, long Total)> ListAsync(
        ClaimsPrincipal principal, DateOnly month, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var command = await ScopeSql.CommandAsync(dataSource, principal, paged ? ListQuery + " LIMIT @take OFFSET @skip" : ListQuery, ct);
        command.Parameters.AddWithValue("from", month);
        command.Parameters.AddWithValue("to", month.AddMonths(1));
        if (paged) PagedRows.BindPage(command, paging);
        return await PagedRows.ReadAsync(command, paged, reader => new AdvertisingExpenseRow(
            reader.GetGuid(0), reader.GetGuid(1), reader.GetString(2), reader.IsDBNull(3) ? null : reader.GetString(3),
            reader.GetFieldValue<DateOnly>(4), reader.GetInt32(5), reader.GetDecimal(6), reader.GetDecimal(7), reader.GetInt32(8),
            reader.GetDecimal(9), reader.IsDBNull(10) ? null : reader.GetString(10), reader.GetFieldValue<DateTimeOffset>(11)), ct);
    }

    /// <summary>Inserts the run when the circle exists; null otherwise. A circle removed meanwhile raises foreign key violation 23503.</summary>
    public async Task<CreatedAdvertisingExpense?> InsertAsync(AdvertisingExpenseWriteRequest request, decimal dailyCost, Guid actor, CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand("""
            INSERT INTO advertising_expenses(circle_id,platform,start_date,days_count,daily_cost,note,recorded_by)
            SELECT c.id,@platform,@date,@days,@daily,@note,@actor FROM circles c WHERE c.id=@circle AND c.is_trashed=FALSE
            RETURNING id,total_amount;
            """);
        command.Parameters.AddWithValue("circle", request.CircleId);
        command.AddNullableText("platform", request.Platform);
        command.Parameters.AddWithValue("date", request.StartDate);
        command.Parameters.AddWithValue("days", request.DaysCount);
        command.Parameters.AddWithValue("daily", dailyCost);
        command.AddNullableText("note", request.Note);
        command.Parameters.AddWithValue("actor", actor);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? new CreatedAdvertisingExpense(reader.GetGuid(0), reader.GetDecimal(1)) : null;
    }

    /// <summary>The live run in a live circle, locked for the transaction; null when there is none.</summary>
    public async Task<StoredAdvertisingExpense?> LockAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            SELECT a.circle_id,a.platform,a.start_date,a.days_count,a.daily_cost,a.total_amount,a.note
            FROM advertising_expenses a
            JOIN circles c ON c.id=a.circle_id
            WHERE a.id=@id AND a.is_trashed=FALSE AND c.is_trashed=FALSE
            FOR UPDATE OF a;
            """, connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new StoredAdvertisingExpense(reader.GetGuid(0), reader.IsDBNull(1) ? null : reader.GetString(1), reader.GetFieldValue<DateOnly>(2),
            reader.GetInt32(3), reader.GetDecimal(4), reader.GetDecimal(5), reader.IsDBNull(6) ? null : reader.GetString(6));
    }

    /// <summary>Changes the run (the new circle must be live); returns its circle and the total the database computed, or null.</summary>
    public async Task<(Guid CircleId, decimal TotalAmount)?> UpdateAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, AdvertisingExpenseWriteRequest request,
        string? platform, string? note, decimal dailyCost, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            UPDATE advertising_expenses a
            SET circle_id=@circle,platform=@platform,start_date=@date,days_count=@days,daily_cost=@daily,note=@note
            FROM circles c
            WHERE a.id=@id AND c.id=@circle AND c.is_trashed=FALSE AND a.is_trashed=FALSE
            RETURNING a.circle_id,a.total_amount;
            """, connection, transaction);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("circle", request.CircleId);
        command.AddNullableText("platform", platform);
        command.Parameters.AddWithValue("date", request.StartDate);
        command.Parameters.AddWithValue("days", request.DaysCount);
        command.Parameters.AddWithValue("daily", dailyCost);
        command.AddNullableText("note", note);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? (reader.GetGuid(0), reader.GetDecimal(1)) : null;
    }
}
