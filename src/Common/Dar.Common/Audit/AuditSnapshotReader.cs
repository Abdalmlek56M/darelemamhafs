using Npgsql;

namespace Dar.Common.Audit;

/// <summary>
/// Reads one row as JSON for the audit trail (before and after a change). Binary and secret columns are
/// removed in SQL, so they can never reach the log. Unknown tables answer null.
/// </summary>
public static class AuditSnapshotReader
{
    public static async Task<string?> ReadAsync(NpgsqlDataSource dataSource, string table, Guid id, CancellationToken ct)
    {
        await using var connection = await dataSource.OpenConnectionAsync(ct);
        return await ReadAsync(connection, null, table, id, ct);
    }

    public static async Task<string?> ReadAsync(NpgsqlConnection connection, NpgsqlTransaction? transaction, string table, Guid id, CancellationToken ct)
    {
        if (!AuditedTables.CanSnapshot(table)) return null;
        await using var command = new NpgsqlCommand(
            $"SELECT (to_jsonb(t) - 'receipt_data' - 'logo_data' - 'avatar_data' - 'password_hash')::text FROM public.{table} t WHERE id=@id;",
            connection, transaction);
        command.Parameters.AddWithValue("id", id);
        return (string?)await command.ExecuteScalarAsync(ct);
    }
}
