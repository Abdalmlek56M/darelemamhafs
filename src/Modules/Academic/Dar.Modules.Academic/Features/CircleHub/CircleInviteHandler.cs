using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Enrollments;
using Npgsql;

namespace Dar.Modules.Academic.Features.CircleHub;

public sealed class CircleInviteHandler(NpgsqlDataSource db, CircleAccessGuard guard)
{
    public async Task<PublicCircleInviteResponse> GetPublicInviteAsync(string code, ClaimsPrincipal? principal, CancellationToken ct)
    {
        var normalized = (code ?? "").Trim().ToLowerInvariant();
        if (normalized.Length is < 4 or > 32)
            throw AppException.NotFound("رابط الدعوة غير صالح.");

        await using var conn = await db.OpenConnectionAsync(ct);
        Guid circleId;
        string circleName, circleType;
        string? circleCode, teacherName, scheduleText, description;
        bool inviteEnabled, isActive;

        await using (var cmd = new NpgsqlCommand("""
            SELECT c.id, c.name, c.circle_code, t.full_name, c.schedule_text,
                   COALESCE(c.circle_type, 'group'), COALESCE(c.is_children, FALSE),
                   c.description, COALESCE(c.invite_enabled, TRUE), c.is_active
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

            var userId = CircleAccessGuard.TryUserId(principal);
            var authenticated = userId.HasValue;
            var profileCompleted = true;
            var membershipStatus = "none";
            Guid? pendingRequestId = null;
            string? reviewNote = null;

            await r.CloseAsync();

            if (userId is { } uid && principal is not null)
            {
                await using (var pCmd = new NpgsqlCommand("SELECT COALESCE(profile_completed, TRUE) FROM app_users WHERE id = @uid;", conn))
                {
                    pCmd.Parameters.AddWithValue("uid", uid);
                    profileCompleted = (bool)(await pCmd.ExecuteScalarAsync(ct) ?? true);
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
                authenticated, profileCompleted, membershipStatus, pendingRequestId, reviewNote);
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
        string? teacherName;
        bool inviteEnabled, isActive;
        await using (var cmd = new NpgsqlCommand("""
            SELECT c.id, c.name, t.full_name, COALESCE(c.invite_enabled, TRUE), c.is_active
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
        }

        if (!isActive || !inviteEnabled)
            throw new AppException("رابط الانضمام لهذه الحلقة متوقف حاليًا. تواصل مع إدارة الدار.", 409);

        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (access.HasAccess)
            throw new AppException("أنت منضم بالفعل لهذه الحلقة ويمكنك الدخول لمساحتها مباشرة.", 409);

        Guid? existingStudentId = null;
        await using (var sCmd = new NpgsqlCommand("SELECT student_id FROM app_users WHERE id = @uid;", conn))
        {
            sCmd.Parameters.AddWithValue("uid", userId);
            var val = await sCmd.ExecuteScalarAsync(ct);
            if (val is Guid g) existingStudentId = g;
        }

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

    public async Task<IReadOnlyList<CircleJoinRequestItem>> ListJoinRequestsAsync(string? status, Guid? circleId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var userId = CircleAccessGuard.TryUserId(principal) ?? throw AppException.Unauthorized("سجّل الدخول أولًا.");
        var isAdmin = CircleAccessGuard.IsAdmin(principal);
        if (!isAdmin && !CircleAccessGuard.HasPerm(principal, "circles.requests.approve"))
            throw AppException.Forbidden("ليست لديك صلاحية مراجعة طلبات الانضمام للحلقات.");

        var statusFilter = string.IsNullOrWhiteSpace(status) ? "pending" : status.Trim().ToLowerInvariant();
        if (statusFilter is not ("pending" or "approved" or "rejected" or "all"))
            statusFilter = "pending";

        Guid? userTeacherId = Guid.TryParse(principal.FindFirstValue("teacher_id"), out var parsedTid) ? parsedTid : null;

        await using var conn = await db.OpenConnectionAsync(ct);
        var sql = """
            SELECT jr.id, jr.circle_id, c.name, jr.user_id, u.display_name, u.email,
                   u.country, u.nationality, u.date_of_birth, u.phone, u.whatsapp_phone,
                   u.telegram_handle, u.native_language, u.marital_status,
                   jr.note, jr.status, jr.review_note, jr.created_at, jr.reviewed_at,
                   c.teacher_id
            FROM circle_join_requests jr
            JOIN circles c ON c.id = jr.circle_id AND c.is_trashed = FALSE
            JOIN app_users u ON u.id = jr.user_id
            WHERE (@status = 'all' OR jr.status = @status)
              AND (@cid IS NULL OR jr.circle_id = @cid)
            ORDER BY jr.created_at DESC
            LIMIT 200;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("status", statusFilter);
        cmd.Parameters.AddWithValue("cid", (object?)circleId ?? DBNull.Value);

        var rawRows = new List<(CircleJoinRequestItem Item, Guid? TeacherId)>();
        await using (var r = await cmd.ExecuteReaderAsync(ct))
        {
            while (await r.ReadAsync(ct))
            {
                DateOnly? dob = r.IsDBNull(8) ? null : r.GetFieldValue<DateOnly>(8);
                var item = new CircleJoinRequestItem(
                    r.GetGuid(0),
                    r.GetGuid(1),
                    r.GetString(2),
                    r.GetGuid(3),
                    r.GetString(4),
                    r.IsDBNull(5) ? null : r.GetString(5),
                    r.IsDBNull(6) ? null : r.GetString(6),
                    r.IsDBNull(7) ? null : r.GetString(7),
                    dob?.ToString("yyyy-MM-dd"),
                    r.IsDBNull(9) ? null : r.GetString(9),
                    r.IsDBNull(10) ? null : r.GetString(10),
                    r.IsDBNull(11) ? null : r.GetString(11),
                    r.IsDBNull(12) ? null : r.GetString(12),
                    r.IsDBNull(13) ? null : r.GetString(13),
                    r.IsDBNull(14) ? null : r.GetString(14),
                    r.GetString(15),
                    r.IsDBNull(16) ? null : r.GetString(16),
                    r.GetFieldValue<DateTimeOffset>(17),
                    r.IsDBNull(18) ? null : r.GetFieldValue<DateTimeOffset>(18));
                rawRows.Add((item, r.IsDBNull(19) ? null : r.GetGuid(19)));
            }
        }

        if (isAdmin)
            return rawRows.Select(x => x.Item).ToList();

        var filtered = new List<CircleJoinRequestItem>();
        foreach (var (item, teacherId) in rawRows)
        {
            if (userTeacherId.HasValue && teacherId == userTeacherId.Value)
            {
                filtered.Add(item);
                continue;
            }
            if (await guard.IsCircleWithinUserScopeAsync(conn, userId, item.CircleId, teacherId, ct))
            {
                filtered.Add(item);
            }
        }
        return filtered;
    }

    public async Task<CircleJoinRequestItem> ApproveJoinRequestAsync(Guid requestId, ReviewJoinRequestBody body, ClaimsPrincipal principal, CancellationToken ct)
    {
        var actorId = CircleAccessGuard.TryUserId(principal) ?? throw AppException.Unauthorized("سجّل الدخول أولًا.");
        var actorName = CircleAccessGuard.DisplayNameOf(principal);

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        Guid circleId, applicantUserId;
        Guid? existingStudentId;
        string status, circleName, applicantName;
        decimal circleFee;
        string? applicantPhone, applicantWhatsapp, country, nationality, telegram;
        DateOnly? dob;

        await using (var sel = new NpgsqlCommand("""
            SELECT jr.circle_id, jr.user_id, jr.status, c.name, COALESCE(c.monthly_fee, 0),
                   u.student_id, u.display_name, u.phone, u.whatsapp_phone, u.date_of_birth,
                   u.country, u.nationality, u.telegram_handle
            FROM circle_join_requests jr
            JOIN circles c ON c.id = jr.circle_id AND c.is_trashed = FALSE
            JOIN app_users u ON u.id = jr.user_id
            WHERE jr.id = @id
            FOR UPDATE OF jr;
            """, conn, tx))
        {
            sel.Parameters.AddWithValue("id", requestId);
            await using var r = await sel.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct))
                throw AppException.NotFound("طلب الانضمام غير موجود.");
            circleId = r.GetGuid(0);
            applicantUserId = r.GetGuid(1);
            status = r.GetString(2);
            circleName = r.GetString(3);
            circleFee = r.GetDecimal(4);
            existingStudentId = r.IsDBNull(5) ? null : r.GetGuid(5);
            applicantName = r.GetString(6);
            applicantPhone = r.IsDBNull(7) ? null : r.GetString(7);
            applicantWhatsapp = r.IsDBNull(8) ? null : r.GetString(8);
            dob = r.IsDBNull(9) ? null : r.GetFieldValue<DateOnly>(9);
            country = r.IsDBNull(10) ? null : r.GetString(10);
            nationality = r.IsDBNull(11) ? null : r.GetString(11);
            telegram = r.IsDBNull(12) ? null : r.GetString(12);
        }

        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanApproveRequests)
            throw AppException.Forbidden("ليست لديك صلاحية قبول طلبات الانضمام لهذه الحلقة.");

        if (status != "pending")
            throw new AppException("تمت مراجعة هذا الطلب بالفعل.", 409);

        var studentId = existingStudentId;
        if (!studentId.HasValue)
        {
            // Auto-create student record from the verified user profile and link it to app_users.student_id.
            studentId = Guid.NewGuid();
            var studentCode = "STU-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(3));
            int? ageYears = dob is { } d ? Math.Clamp(DateOnly.FromDateTime(DateTime.UtcNow).Year - d.Year, 4, 110) : null;
            var bestPhone = !string.IsNullOrWhiteSpace(applicantWhatsapp) ? applicantWhatsapp : applicantPhone;
            var notesParts = new List<string> { "انضم عبر رابط الحلقة" };
            if (!string.IsNullOrWhiteSpace(country)) notesParts.Add($"البلد: {country}");
            if (!string.IsNullOrWhiteSpace(nationality)) notesParts.Add($"الجنسية: {nationality}");
            if (!string.IsNullOrWhiteSpace(telegram)) notesParts.Add($"تليجرام: {telegram}");

            await using (var insStu = new NpgsqlCommand("""
                INSERT INTO students (id, student_code, full_name, age_years, phone, joined_on, status, notes)
                VALUES (@id, @code, @name, @age, @phone, CURRENT_DATE, 'active', @notes);
                """, conn, tx))
            {
                insStu.Parameters.AddWithValue("id", studentId.Value);
                insStu.Parameters.AddWithValue("code", studentCode);
                insStu.Parameters.AddWithValue("name", applicantName);
                insStu.Parameters.AddWithValue("age", (object?)ageYears ?? DBNull.Value);
                insStu.Parameters.AddWithValue("phone", (object?)bestPhone ?? DBNull.Value);
                insStu.Parameters.AddWithValue("notes", string.Join(" · ", notesParts));
                await insStu.ExecuteNonQueryAsync(ct);
            }

            await using (var linkUser = new NpgsqlCommand("UPDATE app_users SET student_id = @sid, updated_at = now() WHERE id = @uid;", conn, tx))
            {
                linkUser.Parameters.AddWithValue("sid", studentId.Value);
                linkUser.Parameters.AddWithValue("uid", applicantUserId);
                await linkUser.ExecuteNonQueryAsync(ct);
            }
        }

        // Ensure an active enrollment exists for this student in this circle.
        Guid? existingEnrollmentId = null;
        string? existingEnrollmentStatus = null;
        await using (var chkEnr = new NpgsqlCommand("""
            SELECT id, status FROM circle_enrollments
            WHERE student_id = @sid AND circle_id = @cid AND is_trashed = FALSE AND status IN ('active', 'paused')
            LIMIT 1;
            """, conn, tx))
        {
            chkEnr.Parameters.AddWithValue("sid", studentId.Value);
            chkEnr.Parameters.AddWithValue("cid", circleId);
            await using var er = await chkEnr.ExecuteReaderAsync(ct);
            if (await er.ReadAsync(ct))
            {
                existingEnrollmentId = er.GetGuid(0);
                existingEnrollmentStatus = er.GetString(1);
            }
        }

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (existingEnrollmentId is null)
        {
            var newEnrollmentId = Guid.NewGuid();
            await using var insEnr = new NpgsqlCommand("""
                INSERT INTO circle_enrollments (id, student_id, circle_id, starts_on, status, agreed_monthly_fee)
                VALUES (@id, @sid, @cid, @starts, 'active', @fee);
                """, conn, tx);
            insEnr.Parameters.AddWithValue("id", newEnrollmentId);
            insEnr.Parameters.AddWithValue("sid", studentId.Value);
            insEnr.Parameters.AddWithValue("cid", circleId);
            insEnr.Parameters.AddWithValue("starts", today);
            insEnr.Parameters.AddWithValue("fee", circleFee);
            await insEnr.ExecuteNonQueryAsync(ct);

            await EnrollmentStatusEvents.InsertAsync(conn, tx, newEnrollmentId, "enrollment.status.baseline", "active", today, "انضمام مقبول عبر رابط الحلقة.", actorId, ct);
        }
        else if (existingEnrollmentStatus == "paused")
        {
            await using var actEnr = new NpgsqlCommand("UPDATE circle_enrollments SET status = 'active', updated_at = now() WHERE id = @id;", conn, tx);
            actEnr.Parameters.AddWithValue("id", existingEnrollmentId.Value);
            await actEnr.ExecuteNonQueryAsync(ct);
        }

        var reviewNote = string.IsNullOrWhiteSpace(body.ReviewNote) ? null : body.ReviewNote.Trim();
        await using (var updReq = new NpgsqlCommand("""
            UPDATE circle_join_requests
            SET status = 'approved', student_id = @sid, reviewed_by_user_id = @actor, reviewed_at = now(), review_note = @note, updated_at = now()
            WHERE id = @id;
            """, conn, tx))
        {
            updReq.Parameters.AddWithValue("sid", studentId.Value);
            updReq.Parameters.AddWithValue("actor", actorId);
            updReq.Parameters.AddWithValue("note", (object?)reviewNote ?? DBNull.Value);
            updReq.Parameters.AddWithValue("id", requestId);
            await updReq.ExecuteNonQueryAsync(ct);
        }

        await AuditLogWriter.WriteAsync(
            conn, tx, actorId, actorName,
            "circle.join_request.approve", "circle_join_request", requestId,
            afterJson: JsonSerializer.Serialize(new { circleId, circleName, applicantUserId, studentId, reviewNote }),
            requestPath: $"/api/v1/circles/join-requests/{requestId}/approve",
            httpMethod: "POST", canRestore: false, cancellationToken: ct);

        await tx.CommitAsync(ct);

        var refreshed = await ListJoinRequestsAsync("all", circleId, principal, ct);
        return refreshed.First(x => x.Id == requestId);
    }

    public async Task<CircleJoinRequestItem> RejectJoinRequestAsync(Guid requestId, ReviewJoinRequestBody body, ClaimsPrincipal principal, CancellationToken ct)
    {
        var actorId = CircleAccessGuard.TryUserId(principal) ?? throw AppException.Unauthorized("سجّل الدخول أولًا.");
        var actorName = CircleAccessGuard.DisplayNameOf(principal);

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        Guid circleId;
        string status;
        await using (var sel = new NpgsqlCommand("SELECT circle_id, status FROM circle_join_requests WHERE id = @id FOR UPDATE;", conn, tx))
        {
            sel.Parameters.AddWithValue("id", requestId);
            await using var r = await sel.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct))
                throw AppException.NotFound("طلب الانضمام غير موجود.");
            circleId = r.GetGuid(0);
            status = r.GetString(1);
        }

        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanApproveRequests)
            throw AppException.Forbidden("ليست لديك صلاحية رفض طلبات الانضمام لهذه الحلقة.");

        if (status != "pending")
            throw new AppException("تمت مراجعة هذا الطلب بالفعل.", 409);

        var reviewNote = string.IsNullOrWhiteSpace(body.ReviewNote) ? null : body.ReviewNote.Trim();
        await using (var upd = new NpgsqlCommand("""
            UPDATE circle_join_requests
            SET status = 'rejected', reviewed_by_user_id = @actor, reviewed_at = now(), review_note = @note, updated_at = now()
            WHERE id = @id;
            """, conn, tx))
        {
            upd.Parameters.AddWithValue("actor", actorId);
            upd.Parameters.AddWithValue("note", (object?)reviewNote ?? DBNull.Value);
            upd.Parameters.AddWithValue("id", requestId);
            await upd.ExecuteNonQueryAsync(ct);
        }

        await AuditLogWriter.WriteAsync(
            conn, tx, actorId, actorName,
            "circle.join_request.reject", "circle_join_request", requestId,
            afterJson: JsonSerializer.Serialize(new { circleId, reviewNote }),
            requestPath: $"/api/v1/circles/join-requests/{requestId}/reject",
            httpMethod: "POST", canRestore: false, cancellationToken: ct);

        await tx.CommitAsync(ct);

        var refreshed = await ListJoinRequestsAsync("all", circleId, principal, ct);
        return refreshed.First(x => x.Id == requestId);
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
