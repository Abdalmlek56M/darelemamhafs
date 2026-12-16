using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Enrollments;
using Npgsql;

namespace Dar.Modules.Academic.Features.CircleHub;

public sealed partial class CircleInviteHandler
{
    public async Task<IReadOnlyList<CircleJoinRequestItem>> ListJoinRequestsAsync(string? status, Guid? circleId, ClaimsPrincipal principal, CancellationToken ct, Guid? requestId = null)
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
              AND (@requestId::uuid IS NULL OR jr.id = @requestId)
              AND (@cid::uuid IS NULL OR jr.circle_id = @cid)
            ORDER BY jr.created_at DESC
            LIMIT 200;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("status", statusFilter);
        cmd.Parameters.AddWithValue("requestId", (object?)requestId ?? DBNull.Value);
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
        bool validStudent, complete, sameLink;
        string status, circleName, applicantName;
        decimal circleFee;
        string? applicantPhone, applicantWhatsapp, country, nationality, telegram, applicantGender, audienceGender;
        DateOnly? dob;

        await using (var sel = new NpgsqlCommand("""
            SELECT jr.circle_id, jr.user_id, jr.status, c.name, COALESCE(c.monthly_fee, 0),
                   u.student_id, u.display_name, u.phone, u.whatsapp_phone, u.date_of_birth,
                   u.country, u.nationality, u.telegram_handle,
                   COALESCE(u.role_code = 'student', FALSE) AND u.is_active AND NOT u.is_locked AND c.is_active,
                   dar_profile_complete(u), jr.student_id IS NULL OR jr.student_id IS NOT DISTINCT FROM u.student_id,
                   u.gender, c.audience_gender
            FROM circle_join_requests jr
            JOIN circles c ON c.id = jr.circle_id AND c.is_trashed = FALSE
            JOIN app_users u ON u.id = jr.user_id
            WHERE jr.id = @id
            FOR UPDATE OF jr, u;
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
            validStudent = r.GetBoolean(13);
            complete = r.GetBoolean(14);
            sameLink = r.GetBoolean(15);
            applicantGender = r.IsDBNull(16) ? null : r.GetString(16);
            audienceGender = r.IsDBNull(17) ? null : r.GetString(17);
        }

        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanApproveRequests)
            throw AppException.Forbidden("ليست لديك صلاحية قبول طلبات الانضمام لهذه الحلقة.");

        if (status != "pending")
            throw new AppException("تمت مراجعة هذا الطلب بالفعل.", 409);

        if (!validStudent || !sameLink)
            throw AppException.Conflict("راجع حالة الحلقة وحساب الطالب والربط قبل الموافقة. لا يمكن قبول طلب ولي أمر.");
        if (!complete)
            throw AppException.Conflict("اطلب من الطالب استكمال بياناته أولًا.");
        if (!string.IsNullOrEmpty(audienceGender) && !string.IsNullOrEmpty(applicantGender) && !string.Equals(audienceGender, applicantGender, StringComparison.OrdinalIgnoreCase))
            throw AppException.Conflict(string.Equals(audienceGender, "female", StringComparison.OrdinalIgnoreCase)
                ? "لا يمكن قبول الطلب: هذه الحلقة مخصّصة للنساء فقط."
                : "لا يمكن قبول الطلب: هذه الحلقة مخصّصة للرجال فقط.");
        var studentId = existingStudentId;
        if (!studentId.HasValue)
        {
            // Auto-create student record from the verified user profile and link it to app_users.student_id.
            studentId = Guid.NewGuid();
            var studentCode = "STU-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(3));
            int? ageYears = dob is { } d ? MemberAge.On(d, DateOnly.FromDateTime(DateTime.UtcNow)) : null;
            var bestPhone = !string.IsNullOrWhiteSpace(applicantWhatsapp) ? applicantWhatsapp : applicantPhone;
            var notesParts = new List<string> { "انضم عبر رابط الحلقة" };
            if (!string.IsNullOrWhiteSpace(country)) notesParts.Add($"البلد: {country}");
            if (!string.IsNullOrWhiteSpace(nationality)) notesParts.Add($"الجنسية: {nationality}");
            if (!string.IsNullOrWhiteSpace(telegram)) notesParts.Add($"تليجرام: {telegram}");

            await using (var insStu = new NpgsqlCommand("""
                INSERT INTO students (id, student_code, full_name, age_years, phone, joined_on, status, notes, gender)
                VALUES (@id, @code, @name, @age, @phone, CURRENT_DATE, 'active', @notes, @gender);
                """, conn, tx))
            {
                insStu.Parameters.AddWithValue("id", studentId.Value);
                insStu.Parameters.AddWithValue("code", studentCode);
                insStu.Parameters.AddWithValue("name", applicantName);
                insStu.Parameters.AddWithValue("age", (object?)ageYears ?? DBNull.Value);
                insStu.Parameters.AddWithValue("phone", (object?)bestPhone ?? DBNull.Value);
                insStu.Parameters.AddWithValue("notes", string.Join(" · ", notesParts));
                insStu.Parameters.AddWithValue("gender", (object?)applicantGender ?? DBNull.Value);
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

        var today = Dar.Common.Domain.CairoTime.Today();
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
            await using var actEnr = new NpgsqlCommand("UPDATE circle_enrollments SET status = 'active' WHERE id = @id;", conn, tx);
            actEnr.Parameters.AddWithValue("id", existingEnrollmentId.Value);
            await actEnr.ExecuteNonQueryAsync(ct);

            await EnrollmentStatusEvents.InsertAsync(conn, tx, existingEnrollmentId.Value, "enrollment.resume", "active", today, "استئناف تلقائي عبر رابط انضمام الحلقة.", actorId, ct);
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

        var refreshed = await ListJoinRequestsAsync("all", circleId, principal, ct, requestId);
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

        var refreshed = await ListJoinRequestsAsync("all", circleId, principal, ct, requestId);
        return refreshed.First(x => x.Id == requestId);
    }
}
