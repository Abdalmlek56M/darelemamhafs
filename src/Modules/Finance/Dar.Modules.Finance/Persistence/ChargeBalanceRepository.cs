using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>
/// What a charge is owed and what was paid against it, read inside the writer's transaction. The charge row is locked first, so two
/// payments (or a payment and an edit) for the same charge are checked one after the other, never against the same old total.
/// </summary>
public sealed class ChargeBalanceRepository
{
    /// <summary>Locks the open (not trashed, not void) charge and returns its amount due; null when there is none.</summary>
    public async Task<decimal?> LockDueAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid chargeId, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT amount_due FROM monthly_charges WHERE id=@id AND is_trashed=FALSE AND voided_at IS NULL FOR UPDATE;", connection, transaction);
        command.Parameters.AddWithValue("id", chargeId);
        return await command.ExecuteScalarAsync(ct) is { } value ? Convert.ToDecimal(value, System.Globalization.CultureInfo.InvariantCulture) : null;
    }

    /// <summary>The sum of the live payments of the charge (void and trashed ones do not count).</summary>
    public async Task<decimal> SumPaidAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid chargeId, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT COALESCE(SUM(amount),0) FROM payments WHERE monthly_charge_id=@id AND is_trashed=FALSE AND voided_at IS NULL;", connection, transaction);
        command.Parameters.AddWithValue("id", chargeId);
        return Convert.ToDecimal(await command.ExecuteScalarAsync(ct) ?? 0m, System.Globalization.CultureInfo.InvariantCulture);
    }
}
