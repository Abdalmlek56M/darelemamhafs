using Dar.Common.Persistence;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>What a void request cancels. Nothing is ever deleted (ADR-0005): the row stays and is marked void by a database function.</summary>
public enum VoidTarget { Charge, Payment }

/// <summary>The void outcomes the database functions answer with: 0 done, 1 not found or trashed, 2 already void, 3 charge has live payments, 5 enrollment period over.</summary>
public static class VoidOutcome
{
    public const int Done = 0, NotFound = 1, AlreadyVoid = 2, HasLivePayments = 3, PeriodOver = 5;
}

/// <summary>Calls dar_void_charge / dar_void_payment and reads the voided row back, in the caller's transaction.</summary>
public sealed class MoneyVoidRepository
{
    public async Task<int> RunAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, VoidTarget target, Guid id, Guid actor, string? reason, CancellationToken ct)
    {
        var sql = target == VoidTarget.Charge ? "SELECT public.dar_void_charge(@id,@actor,@reason);" : "SELECT public.dar_void_payment(@id,@actor,@reason);";
        await using var command = new NpgsqlCommand(sql, connection, transaction);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("actor", actor);
        command.AddNullableText("reason", reason);
        return Convert.ToInt32(await command.ExecuteScalarAsync(ct) ?? 4, System.Globalization.CultureInfo.InvariantCulture);
    }

    /// <summary>The charge as it is after the void: amount, when it was voided, and why.</summary>
    public async Task<(decimal AmountDue, DateTimeOffset? VoidedAt, string? Reason)?> ReadChargeAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT amount_due,voided_at,void_reason FROM monthly_charges WHERE id=@id;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return (reader.GetDecimal(0), reader.IsDBNull(1) ? null : reader.GetFieldValue<DateTimeOffset>(1), reader.IsDBNull(2) ? null : reader.GetString(2));
    }

    /// <summary>The payment as it is after the void: its charge, amount, when it was voided, and why.</summary>
    public async Task<(Guid ChargeId, decimal Amount, DateTimeOffset? VoidedAt, string? Reason)?> ReadPaymentAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT monthly_charge_id,amount,voided_at,void_reason FROM payments WHERE id=@id;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return (reader.GetGuid(0), reader.GetDecimal(1), reader.IsDBNull(2) ? null : reader.GetFieldValue<DateTimeOffset>(2), reader.IsDBNull(3) ? null : reader.GetString(3));
    }
}
