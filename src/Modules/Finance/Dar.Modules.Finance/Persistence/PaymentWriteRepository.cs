using Dar.Common.Persistence;
using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>The statements behind recording a payment and replaying one by its Idempotency-Key. SQL moved unchanged from the legacy API.</summary>
public sealed class PaymentWriteRepository
{
    /// <summary>The live payment an earlier request with this key recorded, or null.</summary>
    public async Task<CreatedPayment?> FindByKeyAsync(NpgsqlConnection connection, string key, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT id, monthly_charge_id, amount, paid_at, method, reference, note FROM payments WHERE client_key=@key AND is_trashed=FALSE;", connection);
        command.Parameters.AddWithValue("key", key);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new CreatedPayment(reader.GetGuid(0), reader.GetGuid(1), reader.GetDecimal(2), reader.GetFieldValue<DateTimeOffset>(3),
            reader.IsDBNull(4) ? null : reader.GetString(4), reader.IsDBNull(5) ? null : reader.GetString(5), reader.IsDBNull(6) ? null : reader.GetString(6));
    }

    /// <summary>Inserts the payment row. The same key twice raises unique violation 23505 (the first payment wins).</summary>
    public async Task InsertAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, PaymentWriteRequest request, decimal amount,
        DateTimeOffset paidAt, Guid actor, string? key, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "INSERT INTO payments(id,monthly_charge_id,amount,paid_at,method,reference,note,recorded_by,client_key) VALUES(@id,@charge,@amount,@date,@method,@reference,@note,@actor,@key);",
            connection, transaction);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("charge", request.MonthlyChargeId);
        command.Parameters.AddWithValue("amount", amount);
        command.Parameters.AddWithValue("date", paidAt);
        command.AddNullableText("method", request.Method);
        command.AddNullableText("reference", request.Reference);
        command.AddNullableText("note", request.Note);
        command.Parameters.AddWithValue("actor", actor);
        command.AddNullableText("key", key);
        await command.ExecuteNonQueryAsync(ct);
    }
}
