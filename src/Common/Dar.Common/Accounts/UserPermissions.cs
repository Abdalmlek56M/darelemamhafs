using Npgsql;

namespace Dar.Common.Accounts;

/// <summary>The permission rows of an account (user_permissions). One writer for account creation and the users screen.</summary>
public static class UserPermissions
{
    /// <summary>Replaces every permission of the account with the distinct codes given.</summary>
    public static async Task ReplaceAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, string[] codes, CancellationToken ct)
    {
        await using (var delete = new NpgsqlCommand("DELETE FROM user_permissions WHERE user_id=@id;", connection, transaction))
        {
            delete.Parameters.AddWithValue("id", id);
            await delete.ExecuteNonQueryAsync(ct);
        }
        foreach (var code in codes.Distinct(StringComparer.Ordinal))
        {
            await using var insert = new NpgsqlCommand("INSERT INTO user_permissions(user_id, permission_code) VALUES (@id, @code);", connection, transaction);
            insert.Parameters.AddWithValue("id", id);
            insert.Parameters.AddWithValue("code", code);
            await insert.ExecuteNonQueryAsync(ct);
        }
    }
}
