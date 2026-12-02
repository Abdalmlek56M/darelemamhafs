using Npgsql;

namespace DarEltahfeez.Api.Services;

/// <summary>
/// A locked payroll month must not change through the trash either: moving a teacher attendance row, or
/// the slot, circle or teacher it hangs on, out of (or back into) the live data changes what the teacher is paid.
/// </summary>
internal static class TrashPayrollGuard
{
    public const string Message = "مسير رواتب شهر له حضور مرتبط بهذا السجل مقفل. افتح المسير من شاشة المواعيد أولًا ثم أعد المحاولة.";

    /// <summary>The attendance rows of the entity, or null when the entity type cannot change a teacher's pay.</summary>
    internal static string? AttendanceFilter(string type) => type.ToLowerInvariant() switch
    {
        "teacher-attendance" => "ta.id = @id",
        "schedule-slot" => "ta.schedule_slot_id = @id",
        "circle" => "ta.circle_id = @id",
        "teacher" => "ta.teacher_id = @id",
        _ => null,
    };

    /// <summary>True when any attendance row tied to the entity sits in a locked payroll month.</summary>
    public static async Task<bool> IsBlockedAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, string type, Guid entityId, CancellationToken ct)
    {
        var filter = AttendanceFilter(type);
        if (filter is null) return false;
        await using var command = new NpgsqlCommand($"""
            SELECT EXISTS(
                SELECT 1 FROM teacher_attendance ta
                JOIN payroll_locks pl ON pl.billing_month = date_trunc('month', ta.session_date)::date AND pl.is_locked = TRUE
                WHERE {filter});
            """, connection, transaction);
        command.Parameters.AddWithValue("id", entityId);
        return (bool)(await command.ExecuteScalarAsync(ct) ?? false);
    }
}
