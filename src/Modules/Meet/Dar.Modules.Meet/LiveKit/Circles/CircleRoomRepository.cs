using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Meet.LiveKit;

public sealed record CircleRoomSettings(string RoomMode, bool ListedOnHome)
{
    public const string Open = "open";
    public const string Scheduled = "scheduled";
    public static readonly CircleRoomSettings Default = new(Open, false);
}

/// <summary>An open room with someone connected, as shown in the live lists.</summary>
public sealed record LiveRoomSummary(
    string InviteCode, string Title, Guid CircleId, string CircleName, Guid? TeacherId,
    string AccessMode, bool GuestAccess, int Connected, bool ListedOnHome = false, bool IsChildren = false,
    string? AudienceGender = null);

/// <summary>Per-circle room rules, and which rooms are live now.</summary>
public sealed class CircleRoomRepository(NpgsqlDataSource db)
{
    /// <summary>A connected seat that stopped reporting for this long is no longer counted.</summary>
    public const int FreshSeconds = 90;

    public async Task<CircleRoomSettings> GetSettingsAsync(Guid circleId, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand(
            "SELECT room_mode, listed_on_home FROM livekit_circle_settings WHERE circle_id = @cid;");
        cmd.Parameters.AddWithValue("cid", circleId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct)
            ? new CircleRoomSettings(reader.GetString(0), reader.GetBoolean(1))
            : CircleRoomSettings.Default;
    }

    public async Task SaveSettingsAsync(Guid circleId, CircleRoomSettings settings, Guid by, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            INSERT INTO livekit_circle_settings(circle_id, room_mode, listed_on_home, updated_by)
            VALUES (@cid, @mode, @listed, @by)
            ON CONFLICT (circle_id) DO UPDATE
            SET room_mode = EXCLUDED.room_mode, listed_on_home = EXCLUDED.listed_on_home,
                updated_by = EXCLUDED.updated_by, updated_at = now();
            """);
        cmd.Parameters.AddWithValue("cid", circleId);
        cmd.Parameters.AddWithValue("mode", settings.RoomMode);
        cmd.Parameters.AddWithValue("listed", settings.ListedOnHome);
        cmd.Parameters.AddWithValue("by", by);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    /// <summary>False only for a "scheduled only" circle outside its weekly appointments.</summary>
    public async Task<bool> MayStartNowAsync(Guid circleId, CancellationToken ct)
    {
        if ((await GetSettingsAsync(circleId, ct)).RoomMode != CircleRoomSettings.Scheduled) return true;
        await using var cmd = db.CreateCommand("""
            SELECT day_of_week, starts_at, duration_minutes FROM circle_schedule_slots
            WHERE circle_id = @cid AND is_active AND is_trashed = FALSE;
            """);
        cmd.Parameters.AddWithValue("cid", circleId);
        var slots = new List<WeeklySlot>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
            slots.Add(new WeeklySlot(reader.GetInt16(0), reader.GetFieldValue<TimeOnly>(1), reader.GetInt32(2)));
        return RoomSchedule.IsWithinWindow(slots, CairoTime.Now().DateTime);
    }

    public async Task<int> CountConnectedAsync(Guid roomId, CancellationToken ct) =>
        (await ListLiveAsync(roomId, ct)).FirstOrDefault()?.Connected ?? 0;

    public async Task<IReadOnlyList<LiveRoomSummary>> ListLiveAsync(Guid? roomId, CancellationToken ct, bool listedOnly = false)
    {
        // The home page is public: a children circle is never on it, whatever was saved.
        var listed = listedOnly
            ? "JOIN livekit_circle_settings cs ON cs.circle_id = r.circle_id AND cs.listed_on_home AND NOT c.is_children"
            : "LEFT JOIN livekit_circle_settings cs ON cs.circle_id = r.circle_id";
        var fresh = $"is_connected AND updated_at > now() - interval '{FreshSeconds} seconds'";
        var one = roomId is null ? string.Empty : "AND r.id = @rid";
        await using var cmd = db.CreateCommand($"""
            SELECT r.invite_code, r.title, c.id, c.name, c.teacher_id, r.access_mode, r.guest_access, count(*)::int,
                   COALESCE(cs.listed_on_home, FALSE), c.is_children, c.audience_gender
            FROM livekit_rooms r
            JOIN circles c ON c.id = r.circle_id AND NOT c.is_trashed
            {listed}
            JOIN (
                SELECT room_id FROM livekit_room_participants WHERE {fresh}
                UNION ALL
                SELECT room_id FROM livekit_room_guests WHERE {fresh}
            ) s ON s.room_id = r.id
            WHERE r.status = 'open' {one}
            GROUP BY r.id, c.id, cs.listed_on_home
            ORDER BY c.name;
            """);
        if (roomId is { } id) cmd.Parameters.AddWithValue("rid", id);
        var list = new List<LiveRoomSummary>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            list.Add(new LiveRoomSummary(
                reader.GetString(0), reader.GetString(1), reader.GetGuid(2), reader.GetString(3),
                reader.IsDBNull(4) ? null : reader.GetGuid(4), reader.GetString(5), reader.GetBoolean(6),
                reader.GetInt32(7), reader.GetBoolean(8), reader.GetBoolean(9),
                reader.IsDBNull(10) ? null : reader.GetString(10)));
        }
        return list;
    }

    public async Task<string?> GetUserGenderAsync(Guid userId, CancellationToken ct)
    {
        if (userId == Guid.Empty) return null;
        await using var cmd = db.CreateCommand("SELECT gender FROM app_users WHERE id = @uid LIMIT 1;");
        cmd.Parameters.AddWithValue("uid", userId);
        return await cmd.ExecuteScalarAsync(ct) as string;
    }
}
