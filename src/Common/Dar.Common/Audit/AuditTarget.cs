using System.Text.Json;
using Npgsql;

namespace Dar.Common.Audit;

/// <summary>The row a write request changes: its table and, when the route or body names it, its id.</summary>
public sealed record AuditTarget(string Table, Guid? Id)
{
    private static readonly Dictionary<string, string> TablesByRoute = new(StringComparer.OrdinalIgnoreCase)
    {
        ["students"] = "students", ["teachers"] = "teachers", ["circles"] = "circles", ["enrollments"] = "circle_enrollments",
        ["schedule-slots"] = "circle_schedule_slots", ["teacher-attendance"] = "teacher_attendance",
        ["advertising-expenses"] = "advertising_expenses", ["operating-expenses"] = "operating_expenses",
        ["charges"] = "monthly_charges", ["payments"] = "payments", ["collection-reports"] = "collection_reports"
    };

    /// <summary>Finds the target from the route (the first segment after /api, the last guid) and, for the trash API, the body.</summary>
    public static AuditTarget? Resolve(string path, string? body)
    {
        var parts = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
        string? table = null;
        Guid? id = null;
        if (parts.Length >= 2) (table, id) = FromRoute(parts);
        if (path.EndsWith("/api/admin/settings", StringComparison.OrdinalIgnoreCase)) return null;
        if (table is null && path.Contains("/api/admin/trash", StringComparison.OrdinalIgnoreCase))
        {
            var fromBody = FromTrashBody(body);
            if (fromBody is null) return null;
            (table, id) = fromBody.Value;
        }
        return table is null ? null : new AuditTarget(table, id);
    }

    private static (string? Table, Guid? Id) FromRoute(string[] parts)
    {
        // A note collection route carries the student's id, not the new note's id: do not mistake the parent for the note row.
        var isStudentNotes = parts[1].Equals("students", StringComparison.OrdinalIgnoreCase) && parts.Length >= 4 &&
            Guid.TryParse(parts[2], out _) && parts[3].Equals("notes", StringComparison.OrdinalIgnoreCase);
        if (isStudentNotes) return ("student_notes", parts.Length >= 5 && Guid.TryParse(parts[4], out var noteId) ? noteId : null);

        TablesByRoute.TryGetValue(parts[1], out var table);
        if (parts[1].Equals("admin", StringComparison.OrdinalIgnoreCase) && parts.Length >= 3 && parts[2].Equals("users", StringComparison.OrdinalIgnoreCase))
            table = "app_users";
        Guid? id = null;
        for (var i = parts.Length - 1; i >= 2; i--)
            if (Guid.TryParse(parts[i], out var parsed)) { id = parsed; break; }
        return (table, id);
    }

    private static (string Table, Guid? Id)? FromTrashBody(string? body)
    {
        try
        {
            using var document = JsonDocument.Parse(body ?? "{}");
            var root = document.RootElement;
            if (!root.TryGetProperty("entityType", out var type) || type.ValueKind != JsonValueKind.String ||
                !AuditedTables.Trash.TryGetValue(type.GetString()!, out var table)) return null;
            Guid? id = root.TryGetProperty("entityId", out var entityId) && Guid.TryParse(entityId.GetString(), out var parsed) ? parsed : null;
            return (table, id);
        }
        catch { return null; }
    }

    /// <summary>
    /// Teacher attendance is saved by (slot, date), not by a route id: find the existing row before the
    /// request so the generic audit can take its before-snapshot.
    /// </summary>
    public async Task<AuditTarget> WithNaturalKeyAsync(NpgsqlDataSource db, string path, string method, string? body, CancellationToken ct)
    {
        if (method != "POST" || !path.Equals("/api/teacher-attendance", StringComparison.OrdinalIgnoreCase) ||
            Table != "teacher_attendance" || Id is not null || string.IsNullOrWhiteSpace(body)) return this;
        try
        {
            using var document = JsonDocument.Parse(body);
            var root = document.RootElement;
            if (!root.TryGetProperty("scheduleSlotId", out var slotValue) || slotValue.ValueKind != JsonValueKind.String ||
                !Guid.TryParse(slotValue.GetString(), out var slotId) ||
                !root.TryGetProperty("sessionDate", out var dateValue) || dateValue.ValueKind != JsonValueKind.String ||
                !DateOnly.TryParse(dateValue.GetString(), System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var sessionDate))
                return this;
            await using var command = db.CreateCommand("SELECT id FROM teacher_attendance WHERE schedule_slot_id=@slot AND session_date=@date;");
            command.Parameters.AddWithValue("slot", slotId);
            command.Parameters.AddWithValue("date", sessionDate);
            return await command.ExecuteScalarAsync(ct) is Guid existing ? this with { Id = existing } : this;
        }
        catch (JsonException) { return this; }
    }
}
