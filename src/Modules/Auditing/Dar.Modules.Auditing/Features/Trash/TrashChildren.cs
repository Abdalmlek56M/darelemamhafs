using Npgsql;

namespace Dar.Modules.Auditing.Features.Trash;

/// <summary>
/// The records that travel with a parent: a circle takes its slots, enrollments, charges, payments, attendance and expenses, a student
/// takes its notes, attendance, enrollments, charges and payments, and so on. One statement per parent type (fixed text, only the id is a
/// parameter), the same statements the legacy API ran.
/// </summary>
public static class TrashChildren
{
    private static string? SqlFor(string parentType) => parentType switch
    {
        "student" => """
            SELECT 'student-note' AS type,'student_notes' AS table_name,id FROM student_notes WHERE student_id=@id AND is_trashed=FALSE
            UNION ALL SELECT 'student-attendance','student_attendance',sa.id FROM student_attendance sa JOIN circle_enrollments ce ON ce.id=sa.enrollment_id WHERE ce.student_id=@id AND sa.is_trashed=FALSE AND ce.is_trashed=FALSE
            UNION ALL SELECT 'enrollment','circle_enrollments',id FROM circle_enrollments WHERE student_id=@id AND is_trashed=FALSE
            UNION ALL SELECT 'monthly-charge','monthly_charges',mc.id FROM monthly_charges mc JOIN circle_enrollments ce ON ce.id=mc.enrollment_id WHERE ce.student_id=@id AND ce.is_trashed=FALSE AND mc.is_trashed=FALSE
            UNION ALL SELECT 'payment','payments',p.id FROM payments p JOIN monthly_charges mc ON mc.id=p.monthly_charge_id JOIN circle_enrollments ce ON ce.id=mc.enrollment_id WHERE ce.student_id=@id AND ce.is_trashed=FALSE AND mc.is_trashed=FALSE AND p.is_trashed=FALSE;
            """,
        "circle" => """
            SELECT 'schedule-slot' AS type,'circle_schedule_slots' AS table_name,id FROM circle_schedule_slots WHERE circle_id=@id AND is_trashed=FALSE
            UNION ALL SELECT 'enrollment','circle_enrollments',id FROM circle_enrollments WHERE circle_id=@id AND is_trashed=FALSE
            UNION ALL SELECT 'monthly-charge','monthly_charges',mc.id FROM monthly_charges mc JOIN circle_enrollments ce ON ce.id=mc.enrollment_id WHERE ce.circle_id=@id AND ce.is_trashed=FALSE AND mc.is_trashed=FALSE
            UNION ALL SELECT 'payment','payments',p.id FROM payments p JOIN monthly_charges mc ON mc.id=p.monthly_charge_id JOIN circle_enrollments ce ON ce.id=mc.enrollment_id WHERE ce.circle_id=@id AND ce.is_trashed=FALSE AND mc.is_trashed=FALSE AND p.is_trashed=FALSE
            UNION ALL SELECT 'teacher-attendance','teacher_attendance',id FROM teacher_attendance WHERE circle_id=@id AND is_trashed=FALSE
            UNION ALL SELECT 'student-attendance','student_attendance',sa.id FROM student_attendance sa JOIN circle_enrollments ce ON ce.id=sa.enrollment_id WHERE ce.circle_id=@id AND sa.is_trashed=FALSE AND ce.is_trashed=FALSE
            UNION ALL SELECT 'advertising-expense','advertising_expenses',id FROM advertising_expenses WHERE circle_id=@id AND is_trashed=FALSE
            UNION ALL SELECT 'operating-expense','operating_expenses',id FROM operating_expenses WHERE circle_id=@id AND is_trashed=FALSE;
            """,
        "monthly-charge" => "SELECT 'payment' AS type,'payments' AS table_name,id FROM payments WHERE monthly_charge_id=@id AND is_trashed=FALSE;",
        "enrollment" => "SELECT 'student-attendance' AS type,'student_attendance' AS table_name,id FROM student_attendance WHERE enrollment_id=@id AND is_trashed=FALSE UNION ALL SELECT 'monthly-charge','monthly_charges',id FROM monthly_charges WHERE enrollment_id=@id AND is_trashed=FALSE UNION ALL SELECT 'payment','payments',p.id FROM payments p JOIN monthly_charges mc ON mc.id=p.monthly_charge_id WHERE mc.enrollment_id=@id AND mc.is_trashed=FALSE AND p.is_trashed=FALSE;",
        "schedule-slot" => "SELECT 'teacher-attendance' AS type,'teacher_attendance' AS table_name,id FROM teacher_attendance WHERE schedule_slot_id=@id AND is_trashed=FALSE UNION ALL SELECT 'student-attendance','student_attendance',id FROM student_attendance WHERE schedule_slot_id=@id AND is_trashed=FALSE;",
        "teacher" => "SELECT 'teacher-note' AS type,'teacher_notes' AS table_name,id FROM teacher_notes WHERE teacher_id=@id AND is_trashed=FALSE UNION ALL SELECT 'teacher-attendance' AS type,'teacher_attendance' AS table_name,id FROM teacher_attendance WHERE teacher_id=@id AND is_trashed=FALSE;",
        _ => null
    };

    /// <summary>The live children of a record that move to the trash with it (empty for a type that has none).</summary>
    public static async Task<List<RelatedRecord>> OfParentAsync(NpgsqlConnection connection, NpgsqlTransaction tx, string parentType, Guid parentId, CancellationToken ct)
    {
        var children = new List<RelatedRecord>();
        if (SqlFor(parentType) is not { } sql) return children;
        await using var query = new NpgsqlCommand(sql, connection, tx);
        query.Parameters.AddWithValue("id", parentId);
        await using var reader = await query.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) children.Add(new RelatedRecord(reader.GetString(0), reader.GetString(1), reader.GetGuid(2)));
        return children.DistinctBy(x => (x.Table, x.Id)).ToList();
    }

    private const string RestoreOrder = "CASE entity_type WHEN 'student-note' THEN 1 WHEN 'teacher-note' THEN 1 WHEN 'schedule-slot' THEN 2 WHEN 'enrollment' THEN 3 WHEN 'teacher-attendance' THEN 4 WHEN 'monthly-charge' THEN 5 WHEN 'payment' THEN 6 WHEN 'advertising-expense' THEN 7 WHEN 'operating-expense' THEN 8 ELSE 9 END";
    private const string PurgeOrder = "CASE entity_type WHEN 'student-note' THEN 1 WHEN 'teacher-note' THEN 1 WHEN 'payment' THEN 2 WHEN 'student-attendance' THEN 3 WHEN 'teacher-attendance' THEN 4 WHEN 'schedule-slot' THEN 5 WHEN 'advertising-expense' THEN 6 WHEN 'operating-expense' THEN 6 WHEN 'monthly-charge' THEN 7 WHEN 'enrollment' THEN 8 ELSE 9 END";

    /// <summary>The open child trash rows of a parent, in the order they must be restored (parents of money before money).</summary>
    public static Task<List<RelatedRecord>> OpenInRestoreOrderAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid parentTrashId, CancellationToken ct) =>
        OpenAsync(connection, tx, parentTrashId, RestoreOrder, ct);

    /// <summary>The open child trash rows of a parent, in the order they must be purged (money before what it hangs on).</summary>
    public static Task<List<RelatedRecord>> OpenInPurgeOrderAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid parentTrashId, CancellationToken ct) =>
        OpenAsync(connection, tx, parentTrashId, PurgeOrder, ct);

    private static async Task<List<RelatedRecord>> OpenAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Guid parentTrashId, string order, CancellationToken ct)
    {
        var children = new List<RelatedRecord>();
        await using var query = new NpgsqlCommand($"SELECT entity_type,entity_id FROM trash_items WHERE parent_trash_id=@parent AND restored_at IS NULL AND purged_at IS NULL ORDER BY {order},deleted_at;", connection, tx);
        query.Parameters.AddWithValue("parent", parentTrashId);
        await using var reader = await query.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
            if (Dar.Common.Audit.AuditedTables.Trash.TryGetValue(reader.GetString(0), out var table))
                children.Add(new RelatedRecord(reader.GetString(0), table, reader.GetGuid(1)));
        return children;
    }
}
