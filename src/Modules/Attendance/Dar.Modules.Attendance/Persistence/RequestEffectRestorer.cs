using System.Text.Json;
using Npgsql;

namespace Dar.Modules.Attendance.Persistence;

/// <summary>
/// Undoes what an approved request did. The request kept the attendance row (and the session) as they were before
/// (effect_before) and after (effect_after): a row that existed is put back as it was, a row the request created is hidden,
/// and a session is put back as it was. SQL moved unchanged from the legacy API.
/// </summary>
public sealed class RequestEffectRestorer
{
    public async Task RestoreAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, string? beforeJson, string? afterJson, CancellationToken ct)
    {
        var before = Parse(beforeJson);
        var after = Parse(afterJson);
        if (Part(before, "attendance") is { } oldAttendance) await RestoreAttendanceAsync(connection, transaction, oldAttendance, ct);
        else if (Part(after, "attendance") is { } newAttendance) await HideAttendanceAsync(connection, transaction, newAttendance.GetProperty("id").GetGuid(), ct);
        if (Part(before, "session") is { } oldSession) await RestoreSessionAsync(connection, transaction, oldSession, ct);
    }

    private static JsonElement Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return default;
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }

    private static JsonElement? Part(JsonElement root, string name) =>
        root.ValueKind == JsonValueKind.Object && root.TryGetProperty(name, out var part) && part.ValueKind == JsonValueKind.Object ? part : null;

    private static async Task RestoreAttendanceAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, JsonElement row, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            UPDATE teacher_attendance ta SET
                teacher_id=b.teacher_id,hourly_rate_snapshot=b.hourly_rate_snapshot,status=b.status,
                duration_minutes=b.duration_minutes,payable_amount=b.payable_amount,note=b.note,
                marked_by=b.marked_by,marked_at=b.marked_at,actual_duration_minutes=b.actual_duration_minutes,
                pay_basis=b.pay_basis,overtime_minutes=b.overtime_minutes,undertime_minutes=b.undertime_minutes,
                is_trashed=b.is_trashed
            FROM jsonb_populate_record(NULL::teacher_attendance, @json::jsonb) b
            WHERE ta.id=@id;
            """, connection, transaction);
        command.Parameters.AddWithValue("json", row.GetRawText());
        command.Parameters.AddWithValue("id", row.GetProperty("id").GetGuid());
        await command.ExecuteNonQueryAsync(ct);
    }

    private static async Task HideAttendanceAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("UPDATE teacher_attendance SET is_trashed=TRUE WHERE id=@id;", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await command.ExecuteNonQueryAsync(ct);
    }

    private static async Task RestoreSessionAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, JsonElement row, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            UPDATE teacher_sessions ts SET
                status=b.status,actual_duration_minutes=b.actual_duration_minutes,
                payable_duration_minutes=b.payable_duration_minutes,pay_basis=b.pay_basis,
                overtime_minutes=b.overtime_minutes,undertime_minutes=b.undertime_minutes,
                note=b.note,updated_at=now()
            FROM jsonb_populate_record(NULL::teacher_sessions, @json::jsonb) b
            WHERE ts.id=@id;
            """, connection, transaction);
        command.Parameters.AddWithValue("json", row.GetRawText());
        command.Parameters.AddWithValue("id", row.GetProperty("id").GetGuid());
        await command.ExecuteNonQueryAsync(ct);
    }
}
