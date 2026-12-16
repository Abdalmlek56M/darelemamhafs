using Npgsql;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// A locked payroll month must not change through the trash either: moving a teacher attendance row, or the slot, circle or teacher it
/// hangs on, out of (or back into) the live data changes what the teacher is paid.
/// </summary>
public static class TrashPayrollGuard
{
    /// <summary>The attendance rows of the entity, or null when the entity type cannot change a teacher's pay.</summary>
    public static string? AttendanceFilter(string type) => type.ToLowerInvariant() switch
    {
        "teacher-attendance" => "ta.id = @id",
        "schedule-slot" => "ta.schedule_slot_id = @id",
        "circle" => "ta.circle_id = @id",
        "teacher" => "ta.teacher_id = @id",
        _ => null,
    };

    /// <summary>True when any attendance row tied to the entity sits in a locked payroll month.
    /// Pass <paramref name="activeOnly"/> = true when moving to trash so already-trashed attendance rows do not block archiving an unused circle.</summary>
    public static async Task<bool> IsBlockedAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string type, Guid entityId, CancellationToken ct, bool activeOnly = false)
    {
        if (AttendanceFilter(type) is not { } filter) return false;
        var activeClause = activeOnly ? " AND ta.is_trashed = FALSE" : "";
        await using var command = new NpgsqlCommand($"""
            SELECT EXISTS(
                SELECT 1 FROM teacher_attendance ta
                JOIN payroll_locks pl ON pl.billing_month = date_trunc('month', ta.session_date)::date AND pl.is_locked = TRUE
                WHERE {filter}{activeClause});
            """, connection, tx);
        command.Parameters.AddWithValue("id", entityId);
        return (bool)(await command.ExecuteScalarAsync(ct) ?? false);
    }
}
