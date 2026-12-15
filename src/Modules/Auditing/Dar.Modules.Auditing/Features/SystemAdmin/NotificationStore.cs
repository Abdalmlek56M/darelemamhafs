using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Auditing.Features.SystemAdmin;

/// <summary>
/// The admin notification centre on the legacy URLs, JSON, statuses and Arabic messages: list with counts, mark read, mark all read and
/// resolve (with a note). A notification is visible to its owner and to supervisors/admins; payment notifications need finance.read and a
/// restricted account sees only its own circles.
/// </summary>
public sealed class NotificationStore(NpgsqlDataSource db)
{
    private const string Visible = """
        (n.user_id=@user OR n.role_scope IN ('supervisor','admin'))
        AND (n.category <> 'payment' OR @canFinance)
        AND (n.scope_circle_id IS NULL OR {{CIRCLE:n.scope_circle_id}})
        AND (n.scope_teacher_id IS NULL OR {{TEACHER:n.scope_teacher_id}})
        """;

    private static bool CanFinance(ClaimsPrincipal p) => p.HasClaim("permission", "finance.read");

    public static bool CanResolve(ClaimsPrincipal p) =>
        p.HasClaim("permission", "attendance.edit")
        || p.HasClaim("permission", "supervisor.attendance.correct")
        || p.HasClaim("permission", "users.manage");

    public async Task<(NotificationList List, long Total)> ListAsync(string filter, Guid userId, ClaimsPrincipal principal, PageRequest paging, bool paged, CancellationToken ct)
    {
        var take = paged ? paging.PageSize : 300;
        var scope = await ScopeSql.LoadAsync(db, principal, ct);
        await using var connection = await db.OpenConnectionAsync(ct);
        int open, unread, resolved;
        await using (var counts = new NpgsqlCommand(ScopeSql.Apply($"""
            SELECT COUNT(*) FILTER (WHERE n.status='open') AS open_count,
                   COUNT(*) FILTER (WHERE n.status='open' AND nr.read_at IS NULL) AS unread_count,
                   COUNT(*) FILTER (WHERE n.status='resolved') AS resolved_count
            FROM notifications n
            LEFT JOIN notification_reads nr ON nr.notification_id=n.id AND nr.user_id=@user
            WHERE {Visible};
            """), connection))
        {
            Bind(counts, scope, userId, principal);
            await using var reader = await counts.ExecuteReaderAsync(ct);
            await reader.ReadAsync(ct);
            open = (int)reader.GetInt64(0); unread = (int)reader.GetInt64(1); resolved = (int)reader.GetInt64(2);
        }

        var rows = new List<NotificationRow>();
        long total = 0;
        await using var command = new NpgsqlCommand(ScopeSql.Apply($"""
            SELECT n.id, n.category, n.status, n.severity, n.title, n.body, n.action_url,
                   n.created_at, n.resolved_at, n.resolution_note, nr.read_at, COUNT(*) OVER() AS total
            FROM notifications n
            LEFT JOIN notification_reads nr ON nr.notification_id=n.id AND nr.user_id=@user
            WHERE {Visible}
              AND (@status='all' OR n.status=@status)
            ORDER BY (n.status='open') DESC, n.created_at DESC, n.id
            LIMIT @take OFFSET @skip;
            """), connection);
        Bind(command, scope, userId, principal);
        command.Parameters.AddWithValue("status", filter);
        command.Parameters.AddWithValue("take", take);
        command.Parameters.AddWithValue("skip", paged ? paging.Offset : 0L);
        await using (var reader = await command.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                rows.Add(new NotificationRow(reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetString(4), reader.GetString(5),
                    reader.IsDBNull(6) ? null : reader.GetString(6), reader.GetFieldValue<DateTimeOffset>(7),
                    reader.IsDBNull(8) ? null : reader.GetFieldValue<DateTimeOffset>(8), reader.IsDBNull(9) ? null : reader.GetString(9),
                    reader.IsDBNull(10) ? null : reader.GetFieldValue<DateTimeOffset>(10)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(command, total, paged, ct);
        return (new NotificationList(new NotificationCounts(open, unread, resolved), rows), total);
    }

    public async Task<bool> IsVisibleAsync(Guid id, Guid userId, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var command = await ScopeSql.CommandAsync(db, principal, $"SELECT EXISTS(SELECT 1 FROM notifications n WHERE n.id=@id AND {Visible});", ct);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("user", userId);
        command.Parameters.AddWithValue("canFinance", CanFinance(principal));
        return (bool)(await command.ExecuteScalarAsync(ct))!;
    }

    public async Task MarkReadAsync(Guid id, Guid userId, CancellationToken ct)
    {
        await using var command = db.CreateCommand("INSERT INTO notification_reads(notification_id,user_id) VALUES(@id,@user) ON CONFLICT (notification_id,user_id) DO NOTHING;");
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("user", userId);
        await command.ExecuteNonQueryAsync(ct);
    }

    public async Task<int> MarkAllReadAsync(Guid userId, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var command = await ScopeSql.CommandAsync(db, principal, $"""
            INSERT INTO notification_reads(notification_id,user_id)
            SELECT n.id,@user FROM notifications n
            WHERE {Visible}
              AND n.status='open'
            ON CONFLICT (notification_id,user_id) DO NOTHING;
            """, ct);
        command.Parameters.AddWithValue("user", userId);
        command.Parameters.AddWithValue("canFinance", CanFinance(principal));
        return await command.ExecuteNonQueryAsync(ct);
    }

    public async Task<IResult> ResolveAsync(Guid id, string note, ClaimsPrincipal principal, CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        string category, status;
        await using (var read = new NpgsqlCommand("SELECT category,status FROM notifications WHERE id=@id FOR UPDATE;", connection, transaction))
        {
            read.Parameters.AddWithValue("id", id);
            await using var reader = await read.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct)) return Results.NotFound();
            category = reader.GetString(0);
            status = reader.GetString(1);
        }
        if (category == "payment") return Results.Conflict(new ApiMessage("تنبيه الاشتراك يُغلق تلقائيًا عند سداد المبلغ بالكامل."));
        if (status == "resolved")
        {
            await transaction.CommitAsync(ct);
            return Results.Ok(new NotificationResolved(id, "resolved", true));
        }

        var actor = AuditActor.IdOf(principal);
        await using (var update = new NpgsqlCommand("UPDATE notifications SET status='resolved',resolved_at=now(),resolved_by=@actor,resolution_note=@note WHERE id=@id;", connection, transaction))
        {
            update.Parameters.AddWithValue("actor", (object?)actor ?? DBNull.Value);
            update.Parameters.AddWithValue("note", note);
            update.Parameters.AddWithValue("id", id);
            await update.ExecuteNonQueryAsync(ct);
        }
        await AuditLogWriter.WriteAsync(db, actor, principal.FindFirstValue("display_name"), "notification.resolve", "notification", id,
            afterJson: JsonSerializer.Serialize(new { note }), requestPath: $"/api/admin/notifications/{id}/resolve", httpMethod: "POST", cancellationToken: ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new NotificationResolved(id, "resolved", false));
    }

    private static void Bind(NpgsqlCommand command, AccessScope scope, Guid userId, ClaimsPrincipal principal)
    {
        ScopeSql.Bind(command, scope);
        command.Parameters.AddWithValue("user", userId);
        command.Parameters.AddWithValue("canFinance", CanFinance(principal));
    }
}
