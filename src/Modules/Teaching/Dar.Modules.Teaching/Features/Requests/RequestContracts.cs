using System.Security.Claims;
using System.Text.Json;
using Npgsql;

namespace Dar.Modules.Teaching.Features.Requests;

public sealed record CreateRequestRequest(
    string Type,
    Guid? ScheduleSlotId,
    DateOnly? Date,
    Guid? AttendanceId,
    string Reason,
    int? ProposedDurationMinutes,
    string? ProposedNote);

public sealed record ReviewRequestRequest(bool Approve, string? Note);

public static class RequestHelpers
{
    public static bool TryType(string? value, out string type)
    {
        type = (value ?? string.Empty).Trim().ToLowerInvariant();
        return type is "absence" or "cancellation" or "correction";
    }

    /// <summary>The schedule stores Sunday as 0, like DateOnly.DayOfWeek.</summary>
    public static bool DateMatchesSlotDay(DateOnly date, short slotDayOfWeek) => (int)date.DayOfWeek == slotDayOfWeek;

    /// <summary>True when the same teacher already has a pending request of the same kind for the same slot and date (or attendance row).</summary>
    public static async Task<bool> HasPendingTwinAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        Guid teacherId,
        string type,
        Guid slotId,
        Guid attendanceId,
        DateOnly? date,
        CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            SELECT EXISTS(
                SELECT 1 FROM attendance_requests
                WHERE teacher_id = @teacher AND request_type = @type AND status = 'pending'
                  AND schedule_slot_id IS NOT DISTINCT FROM @slot
                  AND attendance_id IS NOT DISTINCT FROM @attendance
                  AND request_date IS NOT DISTINCT FROM @date);
            """, connection, transaction);
        command.Parameters.AddWithValue("teacher", teacherId);
        command.Parameters.AddWithValue("type", type);
        command.Parameters.AddWithValue("slot", slotId == Guid.Empty ? DBNull.Value : slotId);
        command.Parameters.AddWithValue("attendance", attendanceId == Guid.Empty ? DBNull.Value : attendanceId);
        command.Parameters.AddWithValue("date", (object?)date ?? DBNull.Value);
        return (bool)(await command.ExecuteScalarAsync(ct) ?? false);
    }

    public static string PayloadJson(int? duration, string? note, string? status) =>
        JsonSerializer.Serialize(new { durationMinutes = duration, note, status });

    public static async Task NotifyTeacherAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        Guid teacherId,
        string title,
        string body,
        Guid requestId,
        string dedupe,
        CancellationToken ct)
    {
        Guid? userId = null;
        await using (var user = new NpgsqlCommand("""
            SELECT id FROM app_users
            WHERE teacher_id = @teacher AND is_active = TRUE AND is_locked = FALSE
            LIMIT 1;
            """, connection, transaction))
        {
            user.Parameters.AddWithValue("teacher", teacherId);
            userId = await user.ExecuteScalarAsync(ct) as Guid?;
        }

        if (userId is null) return;
        await TeachingNotifications.OpenAsync(connection, transaction, userId, null, "attendance", "info",
            title, body, "attendance_request", requestId, "/teacher/requests", dedupe, ct);
    }
}
