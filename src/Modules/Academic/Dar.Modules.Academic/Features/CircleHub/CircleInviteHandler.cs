using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Enrollments;
using Npgsql;

namespace Dar.Modules.Academic.Features.CircleHub;

public sealed partial class CircleInviteHandler(NpgsqlDataSource db, CircleAccessGuard guard)
{
    public async Task<PublicCircleInviteResponse> GetPublicInviteAsync(string code, ClaimsPrincipal? principal, CancellationToken ct)
    {
        var normalized = (code ?? "").Trim().ToLowerInvariant();
        if (normalized.Length is < 4 or > 32)
            throw AppException.NotFound("رابط الدعوة غير صالح.");

        await using var conn = await db.OpenConnectionAsync(ct);
        Guid circleId;
        string circleName, circleType;
        string? circleCode, teacherName, scheduleText, description, audienceGender;
        bool inviteEnabled, isActive;

        await using (var cmd = new NpgsqlCommand("""
            SELECT c.id, c.name, c.circle_code, t.full_name, c.schedule_text,
                   COALESCE(c.circle_type, 'group'), COALESCE(c.is_children, FALSE),
                   c.description, COALESCE(c.invite_enabled, TRUE), c.is_active,
                   c.audience_gender
            FROM circles c
            LEFT JOIN teachers t ON t.id = c.teacher_id
            WHERE lower(c.invite_code) = @code AND c.is_trashed = FALSE
            LIMIT 1;
            """, conn))
        {
            cmd.Parameters.AddWithValue("code", normalized);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct))
                throw AppException.NotFound("رابط الدعوة غير موجود أو تم تحديثه.");

            circleId = r.GetGuid(0);
            circleName = r.GetString(1);
            circleCode = r.IsDBNull(2) ? null : r.GetString(2);
            teacherName = r.IsDBNull(3) ? null : r.GetString(3);
            scheduleText = r.IsDBNull(4) ? null : r.GetString(4);
            circleType = r.GetString(5);
            var isChildren = r.GetBoolean(6);
            description = r.IsDBNull(7) ? null : r.GetString(7);
            inviteEnabled = r.GetBoolean(8);
            isActive = r.GetBoolean(9);
            audienceGender = r.IsDBNull(10) ? null : r.GetString(10);

            var userId = CircleAccessGuard.TryUserId(principal);
            var authenticated = userId.HasValue;
            var profileCompleted = false;
            var studentAccount = false;
            var genderMismatch = false;
            var membershipStatus = "none";
            Guid? pendingRequestId = null;
            string? reviewNote = null;

            await r.CloseAsync();

            if (userId is { } uid && principal is not null)
            {
                await using (var pCmd = new NpgsqlCommand("SELECT dar_profile_complete(app_users), role_code, gender FROM app_users WHERE id = @uid AND is_active AND NOT is_locked;", conn))
                {
                    pCmd.Parameters.AddWithValue("uid", uid);
                    await using var account = await pCmd.ExecuteReaderAsync(ct);
                    if (await account.ReadAsync(ct))
                    {
                        profileCompleted = account.GetBoolean(0);
                        studentAccount = !account.IsDBNull(1) && account.GetString(1) == SystemRoles.Student;
                        var userGender = account.IsDBNull(2) ? null : account.GetString(2);
                        if (!string.IsNullOrEmpty(audienceGender) && !string.IsNullOrEmpty(userGender) && !string.Equals(audienceGender, userGender, StringComparison.OrdinalIgnoreCase))
                            genderMismatch = true;
                    }
                }

                var access = await guard.ResolveAsync(circleId, principal, ct);
                if (access.HasAccess)
                {
                    membershipStatus = "member";
                }
                else
                {
                    await using var reqCmd = new NpgsqlCommand("""
                        SELECT id, status, review_note
                        FROM circle_join_requests
                        WHERE circle_id = @cid AND user_id = @uid
                        ORDER BY created_at DESC
                        LIMIT 1;
                        """, conn);
                    reqCmd.Parameters.AddWithValue("cid", circleId);
                    reqCmd.Parameters.AddWithValue("uid", uid);
                    await using var rr = await reqCmd.ExecuteReaderAsync(ct);
                    if (await rr.ReadAsync(ct))
                    {
                        var st = rr.GetString(1);
                        if (st is "pending" or "rejected")
                        {
                            membershipStatus = st;
                            if (st == "pending") pendingRequestId = rr.GetGuid(0);
                            reviewNote = rr.IsDBNull(2) ? null : rr.GetString(2);
                        }
                    }
                }
            }

            return new PublicCircleInviteResponse(
                circleId, circleName, circleCode, teacherName, scheduleText,
                circleType, isChildren, description, inviteEnabled, isActive,
                authenticated, profileCompleted, studentAccount, membershipStatus, pendingRequestId, reviewNote,
                audienceGender, genderMismatch);
        }
    }

    public async Task<MyJoinRequestItem> SubmitJoinRequestAsync(string code, SubmitJoinRequestBody body, ClaimsPrincipal principal, CancellationToken ct)
    {
        var userId = CircleAccessGuard.TryUserId(principal) ?? throw AppException.Unauthorized("سجّل الدخول أولًا لإرسال طلب الانضمام.");
        var normalized = (code ?? "").Trim().ToLowerInvariant();
        if (normalized.Length is < 4 or > 32)
            throw AppException.NotFound("رابط الدعوة غير صالح.");

        var note = string.IsNullOrWhiteSpace(body.Note) ? null : body.Note.Trim();
        if (note is { Length: > 600 })
            throw AppException.Validation("note", "الملاحظة طويلة جدًا (الحد الأقصى 600 حرف).");

        await using var conn = await db.OpenConnectionAsync(ct);

        Guid circleId;
        string circleName;
        string? teacherName, audienceGender;
        bool inviteEnabled, isActive;
        await using (var cmd = new NpgsqlCommand("""
            SELECT c.id, c.name, t.full_name, COALESCE(c.invite_enabled, TRUE), c.is_active, c.audience_gender
            FROM circles c
            LEFT JOIN teachers t ON t.id = c.teacher_id
            WHERE lower(c.invite_code) = @code AND c.is_trashed = FALSE
            LIMIT 1;
            """, conn))
        {
            cmd.Parameters.AddWithValue("code", normalized);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct))
                throw AppException.NotFound("رابط الدعوة غير موجود أو تم تحديثه.");
            circleId = r.GetGuid(0);
            circleName = r.GetString(1);
            teacherName = r.IsDBNull(2) ? null : r.GetString(2);
            inviteEnabled = r.GetBoolean(3);
            isActive = r.GetBoolean(4);
            audienceGender = r.IsDBNull(5) ? null : r.GetString(5);
        }

        if (!isActive || !inviteEnabled)
            throw new AppException("رابط الانضمام لهذه الحلقة متوقف حاليًا. تواصل مع إدارة الدار.", 409);

        Guid? existingStudentId = null;
        await using (var sCmd = new NpgsqlCommand("SELECT student_id, dar_profile_complete(app_users), role_code, gender FROM app_users WHERE id = @uid AND is_active AND NOT is_locked;", conn))
        {
            sCmd.Parameters.AddWithValue("uid", userId);
            await using var account = await sCmd.ExecuteReaderAsync(ct);
            if (!await account.ReadAsync(ct)) throw AppException.Unauthorized("انتهت الجلسة.");
            if (account.IsDBNull(2) || account.GetString(2) != SystemRoles.Student)
                throw AppException.Forbidden("الدعوة مخصّصة لحساب الطالب. يمكن لولي الأمر المتابعة بعد الربط.");
            if (!account.GetBoolean(1)) throw AppException.Conflict("أكمل بيانات الحساب قبل إرسال طلب الانضمام.");
            var userGender = account.IsDBNull(3) ? null : account.GetString(3);
            if (!string.IsNullOrEmpty(audienceGender) && !string.IsNullOrEmpty(userGender) && !string.Equals(audienceGender, userGender, StringComparison.OrdinalIgnoreCase))
            {
                var audienceMsg = string.Equals(audienceGender, "female", StringComparison.OrdinalIgnoreCase)
                    ? "هذه الحلقة مخصّصة للنساء فقط."
                    : "هذه الحلقة مخصّصة للرجال فقط.";
                throw AppException.Forbidden(audienceMsg);
            }
            if (!account.IsDBNull(0)) existingStudentId = account.GetGuid(0);
        }

        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (access.HasAccess)
            throw AppException.Conflict("أنت منضم بالفعل لهذه الحلقة ويمكنك الدخول لمساحتها مباشرة.");

        var requestId = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;
        try
        {
            await using var ins = new NpgsqlCommand("""
                INSERT INTO circle_join_requests (id, circle_id, user_id, student_id, note, status, created_at, updated_at)
                VALUES (@id, @cid, @uid, @sid, @note, 'pending', @now, @now);
                """, conn);
            ins.Parameters.AddWithValue("id", requestId);
            ins.Parameters.AddWithValue("cid", circleId);
            ins.Parameters.AddWithValue("uid", userId);
            ins.Parameters.AddWithValue("sid", (object?)existingStudentId ?? DBNull.Value);
            ins.Parameters.AddWithValue("note", (object?)note ?? DBNull.Value);
            ins.Parameters.AddWithValue("now", now);
            await ins.ExecuteNonQueryAsync(ct);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw new AppException("لديك بالفعل طلب انضمام قيد المراجعة لهذه الحلقة.", 409);
        }

        return new MyJoinRequestItem(requestId, circleId, circleName, teacherName, "pending", note, null, now, null);
    }

    public async Task<CircleInviteSettingsResponse> GetCircleInviteAsync(Guid circleId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanModerate && !access.CanApproveRequests)
            throw AppException.Forbidden("ليست لديك صلاحية إدارة رابط دعوة هذه الحلقة.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT id, name, invite_code, COALESCE(invite_enabled, TRUE), COALESCE(chat_locked, FALSE), description
            FROM circles
            WHERE id = @cid AND is_trashed = FALSE;
            """, conn);
        cmd.Parameters.AddWithValue("cid", circleId);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct))
            throw AppException.NotFound("الحلقة غير موجودة.");

        var id = r.GetGuid(0);
        var name = r.GetString(1);
        var code = r.IsDBNull(2) ? null : r.GetString(2);
        var enabled = r.GetBoolean(3);
        var chatLocked = r.GetBoolean(4);
        var desc = r.IsDBNull(5) ? null : r.GetString(5);
        await r.CloseAsync();

        if (string.IsNullOrWhiteSpace(code))
        {
            code = GenerateInviteCode();
            await using var upd = new NpgsqlCommand("UPDATE circles SET invite_code = @code, updated_at = now() WHERE id = @cid;", conn);
            upd.Parameters.AddWithValue("code", code);
            upd.Parameters.AddWithValue("cid", circleId);
            await upd.ExecuteNonQueryAsync(ct);
        }

        return new CircleInviteSettingsResponse(id, name, code, enabled, chatLocked, desc);
    }

    public async Task<CircleInviteSettingsResponse> UpdateCircleInviteAsync(Guid circleId, UpdateCircleInviteBody body, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanModerate && !CircleAccessGuard.HasPerm(principal, "circles.invites.manage"))
            throw AppException.Forbidden("ليست لديك صلاحية تعديل إعدادات دعوة هذه الحلقة.");

        var current = await GetCircleInviteAsync(circleId, principal, ct);
        var nextCode = body.RegenerateCode ? GenerateInviteCode() : current.InviteCode;
        var nextEnabled = body.InviteEnabled ?? current.InviteEnabled;
        var nextDesc = body.Description is null ? current.Description : (string.IsNullOrWhiteSpace(body.Description) ? null : body.Description.Trim());
        if (nextDesc is { Length: > 1500 })
            throw AppException.Validation("description", "وصف الحلقة يجب ألا يتجاوز 1500 حرف.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var upd = new NpgsqlCommand("""
            UPDATE circles
            SET invite_code = @code, invite_enabled = @enabled, description = @desc, updated_at = now()
            WHERE id = @cid AND is_trashed = FALSE;
            """, conn);
        upd.Parameters.AddWithValue("code", nextCode);
        upd.Parameters.AddWithValue("enabled", nextEnabled);
        upd.Parameters.AddWithValue("desc", (object?)nextDesc ?? DBNull.Value);
        upd.Parameters.AddWithValue("cid", circleId);
        await upd.ExecuteNonQueryAsync(ct);

        return current with { InviteCode = nextCode, InviteEnabled = nextEnabled, Description = nextDesc };
    }

    public async Task<IReadOnlyList<MyJoinRequestItem>> ListMyRequestsAsync(ClaimsPrincipal principal, CancellationToken ct)
    {
        var userId = CircleAccessGuard.TryUserId(principal) ?? throw AppException.Unauthorized("سجّل الدخول أولًا.");
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT jr.id, jr.circle_id, c.name, t.full_name, jr.status, jr.note, jr.review_note, jr.created_at, jr.reviewed_at
            FROM circle_join_requests jr
            JOIN circles c ON c.id = jr.circle_id AND c.is_trashed = FALSE
            LEFT JOIN teachers t ON t.id = c.teacher_id
            WHERE jr.user_id = @uid
            ORDER BY jr.created_at DESC
            LIMIT 50;
            """, conn);
        cmd.Parameters.AddWithValue("uid", userId);

        var items = new List<MyJoinRequestItem>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            items.Add(new MyJoinRequestItem(
                r.GetGuid(0),
                r.GetGuid(1),
                r.GetString(2),
                r.IsDBNull(3) ? null : r.GetString(3),
                r.GetString(4),
                r.IsDBNull(5) ? null : r.GetString(5),
                r.IsDBNull(6) ? null : r.GetString(6),
                r.GetFieldValue<DateTimeOffset>(7),
                r.IsDBNull(8) ? null : r.GetFieldValue<DateTimeOffset>(8)));
        }
        return items;
    }

    public static string GenerateInviteCode()
    {
        const string alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
        Span<byte> bytes = stackalloc byte[10];
        RandomNumberGenerator.Fill(bytes);
        var chars = new char[10];
        for (var i = 0; i < chars.Length; i++)
            chars[i] = alphabet[bytes[i] % alphabet.Length];
        return new string(chars);
    }
}
