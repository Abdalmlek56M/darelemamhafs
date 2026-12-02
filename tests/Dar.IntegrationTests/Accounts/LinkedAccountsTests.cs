using Dar.Common.Accounts;
using Dar.Common.Security;
using Npgsql;

namespace Dar.IntegrationTests.Accounts;

/// <summary>Characterizes linked account creation on a real database. Every test rolls its transaction back.</summary>
public sealed class LinkedAccountsTests
{
    [Fact]
    public async Task Create_WritesLowerCaseUsernameHashAndPermissions()
    {
        var connection = IntegrationDatabase.Require();
        if (string.IsNullOrWhiteSpace(connection)) return;
        await using var db = NpgsqlDataSource.Create(connection);
        await using var conn = await db.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();

        var id = await LinkedAccounts.CreateAsync(conn, tx, "  ZZ_Linked_Test ", " ولي أمر ZZ-TEST ", "secret1",
            ["account.password.self", "account.password.self"], guardianName: " ولي ", guardianPhone: " ", gender: " Female ");

        await using var read = new NpgsqlCommand("SELECT username, display_name, password_hash, is_active, is_locked, guardian_name, guardian_phone, gender FROM app_users WHERE id=@id", conn, tx);
        read.Parameters.AddWithValue("id", id);
        await using (var reader = await read.ExecuteReaderAsync())
        {
            Assert.True(await reader.ReadAsync());
            Assert.Equal("zz_linked_test", reader.GetString(0));
            Assert.Equal("ولي أمر ZZ-TEST", reader.GetString(1));
            Assert.True(PasswordHash.Verify("secret1", reader.GetString(2)));
            Assert.True(reader.GetBoolean(3));
            Assert.False(reader.GetBoolean(4));
            Assert.Equal("ولي", reader.GetString(5));
            Assert.True(reader.IsDBNull(6));
            Assert.Equal("female", reader.GetString(7));
        }
        await using var count = new NpgsqlCommand("SELECT count(*) FROM user_permissions WHERE user_id=@id", conn, tx);
        count.Parameters.AddWithValue("id", id);
        Assert.Equal(1L, await count.ExecuteScalarAsync());
        await tx.RollbackAsync();
    }

    [Fact]
    public async Task Create_WithADuplicateUsername_Throws()
    {
        var connection = IntegrationDatabase.Require();
        if (string.IsNullOrWhiteSpace(connection)) return;
        await using var db = NpgsqlDataSource.Create(connection);
        await using var conn = await db.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();
        await LinkedAccounts.CreateAsync(conn, tx, "zz_dup_test", "ZZ", "secret1", []);
        await using var savepoint = new NpgsqlCommand("SAVEPOINT s", conn, tx);
        await savepoint.ExecuteNonQueryAsync();
        var error = await Assert.ThrowsAsync<PostgresException>(() => LinkedAccounts.CreateAsync(conn, tx, "ZZ_DUP_TEST", "ZZ", "secret1", []));
        Assert.Equal(PostgresErrorCodes.UniqueViolation, error.SqlState);
        await tx.RollbackAsync();
    }
}
