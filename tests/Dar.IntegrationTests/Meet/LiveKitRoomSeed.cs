using Dar.IntegrationTests.Infrastructure;
using Dar.Modules.Meet.LiveKit;
using Npgsql;

namespace Dar.IntegrationTests.Meet;

/// <summary>One ZZ-TEST circle, room and account for a meeting room test.</summary>
internal sealed class LiveKitRoomSeed
{
    public Guid RoomId { get; } = Guid.NewGuid();
    public Guid UserId { get; } = Guid.NewGuid();
    public Guid CircleId { get; } = Guid.NewGuid();
    public string InviteCode => RoomId.ToString("N")[..12];
    public string RoomName => $"zz-{InviteCode}";
    /// <summary>Null when no disposable database is configured; tests then do nothing.</summary>
    public NpgsqlDataSource? Db { get; private set; }
    public LiveKitParticipantRepository Participants { get; private set; } = null!;
    public string ConnectionString { get; private set; } = string.Empty;

    public async Task CreateAsync()
    {
        var connectionString = IntegrationDatabase.Require();
        if (string.IsNullOrWhiteSpace(connectionString)) return;
        ConnectionString = connectionString;
        Db = NpgsqlDataSource.Create(connectionString);
        await using (var probe = Db.CreateCommand("SELECT to_regclass('livekit_session_attendance') IS NULL;"))
        {
            if ((bool)(await probe.ExecuteScalarAsync())!)
                await PostgresTestDatabase.ApplyMigrationsAsync(connectionString, CancellationToken.None);
        }
        await using var cmd = Db.CreateCommand($"""
            INSERT INTO app_users(id, username, display_name, password_hash)
            VALUES ('{UserId}', 'zz_room_{InviteCode}', 'ZZ-TEST', 'x');
            INSERT INTO circles(id, circle_code, name) VALUES ('{CircleId}', 'ZZ{InviteCode}', 'ZZ-TEST {InviteCode}');
            INSERT INTO livekit_rooms(id, room_name, invite_code, circle_id, title)
            VALUES ('{RoomId}', '{RoomName}', '{InviteCode}', '{CircleId}', 'ZZ-TEST');
            """);
        await cmd.ExecuteNonQueryAsync();
        Participants = new LiveKitParticipantRepository(Db);
    }

    /// <summary>Marks the room ended, as the host's "end for everyone" does.</summary>
    public async Task EndAsync()
    {
        await using var cmd = Db!.CreateCommand("UPDATE livekit_rooms SET status = 'ended', ended_at = now() WHERE id = @id;");
        cmd.Parameters.AddWithValue("id", RoomId);
        await cmd.ExecuteNonQueryAsync();
    }

    public async Task DisposeAsync()
    {
        if (Db is not null) await Db.DisposeAsync();
    }
}
