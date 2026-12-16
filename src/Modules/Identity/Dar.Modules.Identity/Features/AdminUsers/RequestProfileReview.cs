using Dar.Common.Permissions;
using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Identity.Features.AdminUsers;

public sealed record ProfileReviewReceipt(DateTimeOffset ReviewRequestedAt);

public static class RequestProfileReview
{
    public static async Task<IResult> HandleAsync(Guid id, ClaimsPrincipal principal,
        NpgsqlDataSource db, CancellationToken ct)
    {
        var actor = AuditActor.IdOf(principal);
        if (actor is null) return Results.Unauthorized();
        if (actor == id) return AdminUserGuards.Conflict("اختر حسابًا آخر لطلب مراجعة البيانات.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        DateTimeOffset? pending = null;
        await using (var find = new NpgsqlCommand("""
            SELECT is_active, is_locked, profile_review_requested_at
            FROM app_users WHERE id = @id FOR UPDATE;
            """, conn, tx))
        {
            find.Parameters.AddWithValue("id", id);
            await using var r = await find.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return Results.NotFound();
            if (!r.GetBoolean(0) || r.GetBoolean(1))
                return AdminUserGuards.Conflict("لا يمكن إرسال طلب إلى حساب معطّل أو مقفول.");
            if (!r.IsDBNull(2)) pending = r.GetFieldValue<DateTimeOffset>(2);
        }

        // Read permissions after locking the account, using the same connection.
        await using (var access = new NpgsqlCommand(
            "SELECT ARRAY(SELECT permission_code FROM user_permissions WHERE user_id = @id)", conn, tx))
        {
            access.Parameters.AddWithValue("id", id);
            var codes = (string[])(await access.ExecuteScalarAsync(ct))!;
            if (!AccountAuthority.CanManage(principal.FindAll("permission").Select(c => c.Value), codes))
                return Results.Json(new ApiMessage(AccountAuthority.DeniedMessage), statusCode: 403);
        }
        if (pending is { } existing) return Results.Ok(new ProfileReviewReceipt(existing));

        await using var cmd = new NpgsqlCommand("""
            UPDATE app_users SET profile_review_requested_at = clock_timestamp(),
                profile_revision = gen_random_uuid()
            WHERE id = @id RETURNING profile_review_requested_at;
            """, conn, tx);
        cmd.Parameters.AddWithValue("id", id);
        var at = (DateTime)(await cmd.ExecuteScalarAsync(ct))!;
        await AuditLogWriter.WriteAsync(conn, tx, actor, AuditActor.DisplayNameOf(principal),
            "user.profile.request", "app_user", id, httpMethod: "POST",
            requestPath: "/api/admin/users/{id}/profile-review", cancellationToken: ct);
        await tx.CommitAsync(ct);
        return Results.Ok(new ProfileReviewReceipt(at));
    }
}
