using Dar.Common.Persistence;
using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>The statements behind creating, replaying and editing a monthly charge. SQL moved unchanged from the legacy API.</summary>
public sealed class ChargeWriteRepository
{
    /// <summary>The charge an earlier request with this key created (any state), or null.</summary>
    public async Task<CreatedCharge?> FindByKeyAsync(NpgsqlConnection connection, string key, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT id, enrollment_id, billing_month, amount_due, note FROM monthly_charges WHERE client_key=@key;", connection);
        command.Parameters.AddWithValue("key", key);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new CreatedCharge(reader.GetGuid(0), reader.GetGuid(1), reader.GetFieldValue<DateOnly>(2), reader.GetDecimal(3),
            reader.IsDBNull(4) ? null : reader.GetString(4));
    }

    /// <summary>
    /// Inserts the charge when the enrollment is live, its student and circle are live and it has an active day in the month.
    /// Null when any of that fails. A second charge for the same enrollment and month raises unique violation 23505.
    /// </summary>
    public async Task<Guid?> InsertAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, ChargeWriteRequest request, DateOnly month, decimal amountDue, string? key, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            INSERT INTO monthly_charges(enrollment_id,billing_month,amount_due,note,client_key)
            SELECT ce.id,@month,@amount,@note,@key
            FROM circle_enrollments ce
            JOIN students s ON s.id=ce.student_id
            JOIN circles c ON c.id=ce.circle_id
            WHERE ce.id=@enrollment AND ce.is_trashed=FALSE
              AND s.is_trashed=FALSE AND c.is_trashed=FALSE
              AND ce.starts_on<=(@month+INTERVAL '1 month - 1 day')::date
              AND (ce.ends_on IS NULL OR ce.ends_on>=@month)
              AND public.dar_enrollment_has_active_day_in_month(ce.id,@month)
            RETURNING id;
            """, connection, transaction);
        command.Parameters.AddWithValue("enrollment", request.EnrollmentId);
        command.Parameters.AddWithValue("month", month);
        command.Parameters.AddWithValue("amount", amountDue);
        command.AddNullableText("note", request.Note);
        command.AddNullableText("key", key);
        return await command.ExecuteScalarAsync(ct) as Guid?;
    }

    /// <summary>True when the enrollment exists and is not in the trash (it may still have no active day in the month).</summary>
    public async Task<bool> EnrollmentIsLiveAsync(NpgsqlConnection connection, Guid enrollmentId, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM circle_enrollments WHERE id=@id AND is_trashed=FALSE);", connection);
        command.Parameters.AddWithValue("id", enrollmentId);
        return (bool)(await command.ExecuteScalarAsync(ct) ?? false);
    }

    /// <summary>Sets the amount and the note of a charge (the caller holds its row lock); returns the saved values.</summary>
    public async Task<(decimal AmountDue, string? Note)?> UpdateAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, decimal amountDue, string? note, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("UPDATE monthly_charges SET amount_due=@amount,note=@note WHERE id=@id RETURNING id,amount_due,note;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("amount", amountDue);
        command.AddNullableText("note", note);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return (reader.GetDecimal(1), reader.IsDBNull(2) ? null : reader.GetString(2));
    }
}
