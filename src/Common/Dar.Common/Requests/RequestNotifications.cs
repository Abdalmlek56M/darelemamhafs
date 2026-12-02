using Npgsql;

namespace Dar.Common.Requests;

/// <summary>
/// The notifications an attendance request leaves: one for the supervisors while it waits (dedupe key request:{id}) and
/// one for the teacher when it is decided or reopened (dedupe key given by the caller). Re-sending the same key reopens the
/// same notification instead of adding a second one.
/// </summary>
public static class RequestNotifications
{
    public static string SupervisorKey(Guid requestId) => $"request:{requestId}";

    /// <summary>Tells the teacher's account (if she has an active, unlocked one) what happened to her request.</summary>
    public static async Task NotifyTeacherAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid teacherId, Guid requestId,
        string title, string body, string dedupeKey, CancellationToken ct)
    {
        Guid? userId;
        await using (var user = new NpgsqlCommand(
            "SELECT id FROM app_users WHERE teacher_id=@teacher AND is_active=TRUE AND is_locked=FALSE LIMIT 1;", connection, transaction))
        {
            user.Parameters.AddWithValue("teacher", teacherId);
            userId = await user.ExecuteScalarAsync(ct) as Guid?;
        }
        if (userId is null) return;
        await using var command = new NpgsqlCommand("""
            INSERT INTO notifications(user_id,role_scope,category,status,severity,title,body,entity_type,entity_id,action_url,dedupe_key)
            VALUES(@user,'teacher','attendance','open','info',@title,@body,'attendance_request',@id,'/teacher/requests',@dedupe)
            ON CONFLICT(dedupe_key) DO UPDATE SET status='open',resolved_at=NULL,resolved_by=NULL,resolution_note=NULL,title=EXCLUDED.title,body=EXCLUDED.body;
            """, connection, transaction);
        command.Parameters.AddWithValue("user", userId.Value);
        command.Parameters.AddWithValue("title", title);
        command.Parameters.AddWithValue("body", body);
        command.Parameters.AddWithValue("id", requestId);
        command.Parameters.AddWithValue("dedupe", dedupeKey);
        await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Puts the request back in the supervisors' list (a reopened request).</summary>
    public static async Task ReopenForSupervisorsAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid requestId, Guid circleId, Guid teacherId, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            INSERT INTO notifications(user_id,role_scope,category,status,severity,title,body,entity_type,entity_id,action_url,dedupe_key,scope_circle_id,scope_teacher_id)
            VALUES(NULL,'supervisor','attendance','open','info','طلب معاد للمراجعة','تم إرجاع الطلب إلى قائمة المراجعة.','attendance_request',@id,'/supervisor/requests','request:' || @id,@circle,@teacher)
            ON CONFLICT(dedupe_key) DO UPDATE SET status='open',resolved_at=NULL,resolved_by=NULL,resolution_note=NULL,title=EXCLUDED.title,body=EXCLUDED.body,action_url=EXCLUDED.action_url,scope_circle_id=EXCLUDED.scope_circle_id,scope_teacher_id=EXCLUDED.scope_teacher_id;
            """, connection, transaction);
        command.Parameters.AddWithValue("id", requestId);
        command.Parameters.AddWithValue("circle", circleId);
        command.Parameters.AddWithValue("teacher", teacherId);
        await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Closes the open supervisor notification of a request that was decided or deleted.</summary>
    public static async Task ResolveForSupervisorsAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid requestId, Guid? actor, string note, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("""
            UPDATE notifications SET status='resolved',resolved_at=now(),resolved_by=@actor,resolution_note=@note
            WHERE dedupe_key='request:' || @id AND status='open';
            """, connection, transaction);
        command.Parameters.AddWithValue("actor", actor is { } id ? id : DBNull.Value);
        command.Parameters.AddWithValue("note", note);
        command.Parameters.AddWithValue("id", requestId);
        await command.ExecuteNonQueryAsync(ct);
    }
}
