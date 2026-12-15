using Dar.Common.Domain;
using Dar.Common.Payroll;
using Dar.Modules.Attendance.Contracts;
using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>The payroll_locks rows: read one month, lock it (insert or re-lock), unlock it. SQL moved unchanged from the legacy API.</summary>
public sealed class PayrollLockRepository(NpgsqlDataSource dataSource)
{
    public async Task<PayrollLockState> ReadAsync(DateOnly month, CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand("""
            SELECT billing_month,is_locked,locked_at,note,unlocked_at,unlock_note
            FROM payroll_locks WHERE billing_month=@month;
            """);
        command.Parameters.AddWithValue("month", month);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return new PayrollLockState(BillingMonth.Format(month), false, null, null, null, null);
        return new PayrollLockState(
            BillingMonth.Format(reader.GetFieldValue<DateOnly>(0)),
            reader.GetBoolean(1),
            reader.GetFieldValue<DateTimeOffset>(2),
            reader.IsDBNull(3) ? null : reader.GetString(3),
            reader.IsDBNull(4) ? null : reader.GetFieldValue<DateTimeOffset>(4),
            reader.IsDBNull(5) ? null : reader.GetString(5));
    }

    public async Task LockAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, DateOnly month, Guid? actor, string note, CancellationToken ct)
    {
        await PayrollLocks.AcquireMonthLockAsync(connection, transaction, month, ct);
        await using var command = new NpgsqlCommand("""
            INSERT INTO payroll_locks(billing_month,is_locked,locked_by,locked_at,note,unlocked_by,unlocked_at,unlock_note)
            VALUES(@month,TRUE,@actor,now(),@note,NULL,NULL,NULL)
            ON CONFLICT(billing_month) DO UPDATE SET
                is_locked=TRUE,locked_by=@actor,locked_at=now(),note=@note,
                unlocked_by=NULL,unlocked_at=NULL,unlock_note=NULL;
            """, connection, transaction);
        Bind(command, month, actor, note);
        await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>False when the month has no lock row (nothing to open).</summary>
    public async Task<bool> UnlockAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, DateOnly month, Guid? actor, string note, CancellationToken ct)
    {
        await PayrollLocks.AcquireMonthLockAsync(connection, transaction, month, ct);
        await using var command = new NpgsqlCommand("""
            UPDATE payroll_locks SET is_locked=FALSE,unlocked_by=@actor,unlocked_at=now(),unlock_note=@note
            WHERE billing_month=@month;
            """, connection, transaction);
        Bind(command, month, actor, note);
        return await command.ExecuteNonQueryAsync(ct) > 0;
    }

    private static void Bind(NpgsqlCommand command, DateOnly month, Guid? actor, string note)
    {
        command.Parameters.AddWithValue("month", month);
        command.Parameters.AddWithValue("actor", actor is { } id ? id : DBNull.Value);
        command.Parameters.AddWithValue("note", note);
    }
}
