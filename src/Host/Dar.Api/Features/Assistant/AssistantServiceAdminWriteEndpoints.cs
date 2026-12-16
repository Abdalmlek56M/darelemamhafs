using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Assistant;

/// <summary>Admin &amp; finance write endpoints for the school assistant (student updates, teachers, expenses, account linking).</summary>
internal static class AssistantServiceAdminWriteEndpoints
{
    internal static RouteGroupBuilder MapAssistantServiceAdminWriteEndpoints(this RouteGroupBuilder group)
    {
        group.MapPost("/update-student", UpdateStudentAsync);
        group.MapPost("/create-teacher", CreateTeacherAsync);
        group.MapPost("/record-expense", RecordExpenseAsync);
        group.MapPost("/link-user", LinkUserAsync);
        return group;
    }

    private static async Task<IResult> UpdateStudentAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/update-student", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "studentId"), out var studentId))
            return Results.BadRequest(new { message = "studentId required" });

        var phone = AssistantServiceAuth.Str(body, "phone");
        var guardianName = AssistantServiceAuth.Str(body, "guardianName");
        var guardianPhone = AssistantServiceAuth.Str(body, "guardianPhone");
        var notes = AssistantServiceAuth.Str(body, "notes");
        var status = AssistantServiceAuth.Str(body, "status")?.ToLowerInvariant();
        if (status == "inactive") status = "paused";
        if (status is not null && status is not ("active" or "paused" or "withdrawn" or "archived"))
            return Results.BadRequest(new { message = "status must be active, paused, withdrawn, or archived" });

        var approver = AssistantServiceAuth.ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var upd = new NpgsqlCommand("""
            UPDATE students
            SET phone = COALESCE(@phone, phone),
                guardian_name = COALESCE(@gname, guardian_name),
                guardian_phone = COALESCE(@gphone, guardian_phone),
                notes = COALESCE(@notes, notes),
                status = COALESCE(@status, status),
                updated_at = now()
            WHERE id = @id AND is_trashed = FALSE AND status <> 'archived'
            RETURNING id, full_name
            """, conn);
        upd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = studentId;
        upd.Parameters.Add("phone", NpgsqlDbType.Varchar).Value = (object?)phone ?? DBNull.Value;
        upd.Parameters.Add("gname", NpgsqlDbType.Varchar).Value = (object?)guardianName ?? DBNull.Value;
        upd.Parameters.Add("gphone", NpgsqlDbType.Varchar).Value = (object?)guardianPhone ?? DBNull.Value;
        upd.Parameters.Add("notes", NpgsqlDbType.Text).Value = (object?)notes ?? DBNull.Value;
        upd.Parameters.Add("status", NpgsqlDbType.Varchar).Value = (object?)status ?? DBNull.Value;
        await using var r = await upd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return Results.NotFound(new { message = "الطالبة غير موجودة." });
        var fullName = r.GetString(1);
        await r.CloseAsync();

        if (!string.IsNullOrWhiteSpace(phone))
        {
            await using var syncUser = new NpgsqlCommand("UPDATE app_users SET phone = @phone, updated_at = now() WHERE student_id = @sid;", conn);
            syncUser.Parameters.Add("phone", NpgsqlDbType.Varchar).Value = phone;
            syncUser.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await syncUser.ExecuteNonQueryAsync(ct);
        }

        await AuditLogWriter.WriteAsync(db, null, approver, "assistant.student.update", "students", studentId,
            afterJson: JsonSerializer.Serialize(new { studentId, fullName, phone, guardianName, guardianPhone, status }),
            requestPath: "/api/v1/assistant/service/update-student", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, id = studentId, fullName });
    }

    private static async Task<IResult> CreateTeacherAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/create-teacher", ct);
        if (!ok) return err!;
        var fullName = AssistantServiceAuth.Str(body, "fullName");
        if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 180)
            return Results.BadRequest(new { message = "fullName required" });
        var hourlyRate = Math.Max(0m, AssistantServiceAuth.Dec(body, "hourlyRate") ?? 0m);
        if (hourlyRate > 10_000m) return Results.BadRequest(new { message = "invalid hourlyRate" });

        var id = Guid.NewGuid();
        var code = AssistantServiceAuth.Code("TR");
        var approver = AssistantServiceAuth.ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            INSERT INTO teachers (id, teacher_code, full_name, phone, hourly_rate, notes, status)
            VALUES (@id, @code, @name, @phone, @rate, @notes, 'active')
            RETURNING id, teacher_code, full_name
            """, conn);
        cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
        cmd.Parameters.Add("code", NpgsqlDbType.Varchar).Value = code;
        cmd.Parameters.Add("name", NpgsqlDbType.Varchar).Value = fullName;
        cmd.Parameters.Add("phone", NpgsqlDbType.Varchar).Value = (object?)AssistantServiceAuth.Str(body, "phone") ?? DBNull.Value;
        cmd.Parameters.Add("rate", NpgsqlDbType.Numeric).Value = hourlyRate;
        cmd.Parameters.Add("notes", NpgsqlDbType.Text).Value = (object?)AssistantServiceAuth.Str(body, "notes") ?? DBNull.Value;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        await r.ReadAsync(ct);
        var result = new { id = r.GetGuid(0), teacherCode = r.GetString(1), fullName = r.GetString(2), hourlyRate };
        await r.CloseAsync();

        await AuditLogWriter.WriteAsync(db, null, approver, "assistant.teacher.create", "teachers", id,
            afterJson: JsonSerializer.Serialize(result), requestPath: "/api/v1/assistant/service/create-teacher", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(result);
    }

    private static async Task<IResult> RecordExpenseAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/record-expense", ct);
        if (!ok) return err!;
        var category = AssistantServiceAuth.Str(body, "category") ?? "تشغيل";
        var description = AssistantServiceAuth.Str(body, "description");
        var amount = AssistantServiceAuth.Dec(body, "amount") ?? 0m;
        if (string.IsNullOrWhiteSpace(description) || amount <= 0m || amount > 500_000m)
            return Results.BadRequest(new { message = "description and positive amount required" });
        var rawDate = AssistantServiceAuth.Str(body, "expenseDate");
        var expenseDate = DateOnly.TryParse(rawDate, out var d) ? d : CairoTime.Today();
        Guid? circleId = Guid.TryParse(AssistantServiceAuth.Str(body, "circleId"), out var cid) ? cid : null;
        var note = AssistantServiceAuth.Str(body, "note");
        var approver = AssistantServiceAuth.ApproverOf(body);

        var id = Guid.NewGuid();
        await using var conn = await db.OpenConnectionAsync(ct);
        var actorId = await AssistantServiceAuth.ResolveReviewerIdAsync(conn, null, ct);
        await using (var cmd = new NpgsqlCommand("""
            INSERT INTO operating_expenses (id, expense_date, category, description, amount, circle_id, note, recorded_by)
            VALUES (@id, @dt, @cat, @desc, @amt, @cid, @note, @by)
            """, conn))
        {
            cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
            cmd.Parameters.Add("dt", NpgsqlDbType.Date).Value = expenseDate;
            cmd.Parameters.Add("cat", NpgsqlDbType.Varchar).Value = category[..Math.Min(category.Length, 100)];
            cmd.Parameters.Add("desc", NpgsqlDbType.Varchar).Value = description[..Math.Min(description.Length, 240)];
            cmd.Parameters.Add("amt", NpgsqlDbType.Numeric).Value = amount;
            cmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId.HasValue ? circleId.Value : DBNull.Value;
            cmd.Parameters.Add("note", NpgsqlDbType.Text).Value = (object?)note ?? DBNull.Value;
            cmd.Parameters.Add("by", NpgsqlDbType.Uuid).Value = actorId == Guid.Empty ? DBNull.Value : actorId;
            await cmd.ExecuteNonQueryAsync(ct);
        }

        await AuditLogWriter.WriteAsync(db, actorId == Guid.Empty ? null : actorId, approver, "assistant.expense.create", "operating_expenses", id,
            afterJson: JsonSerializer.Serialize(new { id, expenseDate = expenseDate.ToString("yyyy-MM-dd"), category, description, amount, circleId }),
            requestPath: "/api/v1/assistant/service/record-expense", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, id });
    }

    private static async Task<IResult> LinkUserAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/link-user", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "userId"), out var userId))
            return Results.BadRequest(new { message = "userId required" });
        var roleCode = (AssistantServiceAuth.Str(body, "roleCode") ?? "").ToLowerInvariant();
        if (roleCode is not (SystemRoles.Supervisor or SystemRoles.Teacher or SystemRoles.Student or SystemRoles.Guardian))
            return Results.BadRequest(new { message = "roleCode must be supervisor, teacher, student, or guardian" });
        var roleDef = SystemRoles.Find(roleCode)!;

        Guid? studentId = Guid.TryParse(AssistantServiceAuth.Str(body, "studentId"), out var sid) ? sid : null;
        Guid? teacherId = Guid.TryParse(AssistantServiceAuth.Str(body, "teacherId"), out var tid) ? tid : null;
        var guardianStudentIds = new List<Guid>();
        if (body.TryGetProperty("guardianStudentIds", out var gsEl) && gsEl.ValueKind == JsonValueKind.Array)
            foreach (var item in gsEl.EnumerateArray())
                if (item.ValueKind == JsonValueKind.String && Guid.TryParse(item.GetString(), out var gsid))
                    guardianStudentIds.Add(gsid);

        var approver = AssistantServiceAuth.ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        string? existingRole;
        await using (var chk = new NpgsqlCommand("SELECT role_code FROM app_users WHERE id=@id FOR UPDATE", conn, tx))
        {
            chk.Parameters.Add("id", NpgsqlDbType.Uuid).Value = userId;
            var raw = await chk.ExecuteScalarAsync(ct);
            if (raw is null) { await tx.RollbackAsync(ct); return Results.NotFound(new { message = "الحساب غير موجود." }); }
            existingRole = raw as string;
        }
        if (string.Equals(existingRole, SystemRoles.Admin, StringComparison.OrdinalIgnoreCase))
        {
            await tx.RollbackAsync(ct);
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        await using (var upd = new NpgsqlCommand("""
            UPDATE app_users
            SET role_code = @role,
                student_id = CASE WHEN @role = 'student' THEN COALESCE(@sid, student_id) ELSE NULL END,
                teacher_id = CASE WHEN @role = 'teacher' THEN COALESCE(@tid, teacher_id) ELSE NULL END,
                session_version = session_version + 1,
                updated_at = now()
            WHERE id = @id
            """, conn, tx))
        {
            upd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = userId;
            upd.Parameters.Add("role", NpgsqlDbType.Varchar).Value = roleCode;
            upd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId.HasValue ? studentId.Value : DBNull.Value;
            upd.Parameters.Add("tid", NpgsqlDbType.Uuid).Value = teacherId.HasValue ? teacherId.Value : DBNull.Value;
            await upd.ExecuteNonQueryAsync(ct);
        }

        await using (var delPerm = new NpgsqlCommand("DELETE FROM user_permissions WHERE user_id=@id", conn, tx))
        { delPerm.Parameters.Add("id", NpgsqlDbType.Uuid).Value = userId; await delPerm.ExecuteNonQueryAsync(ct); }
        foreach (var perm in roleDef.DefaultPermissions)
        {
            await using var insPerm = new NpgsqlCommand("INSERT INTO user_permissions (user_id, permission_code) VALUES (@id, @code) ON CONFLICT DO NOTHING", conn, tx);
            insPerm.Parameters.Add("id", NpgsqlDbType.Uuid).Value = userId;
            insPerm.Parameters.Add("code", NpgsqlDbType.Varchar).Value = perm;
            await insPerm.ExecuteNonQueryAsync(ct);
        }

        if (roleCode != SystemRoles.Guardian)
        {
            await using var delGs = new NpgsqlCommand("DELETE FROM guardian_students WHERE user_id=@id", conn, tx);
            delGs.Parameters.Add("id", NpgsqlDbType.Uuid).Value = userId;
            await delGs.ExecuteNonQueryAsync(ct);
        }
        else if (guardianStudentIds.Count > 0)
        {
            await using (var delGs = new NpgsqlCommand("DELETE FROM guardian_students WHERE user_id=@id", conn, tx))
            { delGs.Parameters.Add("id", NpgsqlDbType.Uuid).Value = userId; await delGs.ExecuteNonQueryAsync(ct); }
            foreach (var gsid in guardianStudentIds.Distinct().Take(10))
            {
                await using var insGs = new NpgsqlCommand("INSERT INTO guardian_students (user_id, student_id) VALUES (@uid, @sid) ON CONFLICT DO NOTHING", conn, tx);
                insGs.Parameters.Add("uid", NpgsqlDbType.Uuid).Value = userId;
                insGs.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = gsid;
                await insGs.ExecuteNonQueryAsync(ct);
            }
        }

        await tx.CommitAsync(ct);
        await AuditLogWriter.WriteAsync(db, null, approver, "assistant.user.link", "app_users", userId,
            afterJson: JsonSerializer.Serialize(new { userId, roleCode, studentId, teacherId, guardianStudentIds }),
            requestPath: "/api/v1/assistant/service/link-user", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, userId, roleCode });
    }
}
