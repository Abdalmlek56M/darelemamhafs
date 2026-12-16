using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Payroll;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Assistant;

/// <summary>Supervisor operational write endpoints for the school assistant (attendance, notes, teacher assignment, transfers).</summary>
internal static class AssistantServiceOpsWriteEndpoints
{
    internal static RouteGroupBuilder MapAssistantServiceOpsWriteEndpoints(this RouteGroupBuilder group)
    {
        group.MapPost("/mark-attendance", MarkAttendanceAsync);
        group.MapPost("/add-note", AddNoteAsync);
        group.MapPost("/assign-teacher", AssignTeacherAsync);
        group.MapPost("/transfer-student", TransferStudentAsync);
        return group;
    }

    private static async Task<IResult> MarkAttendanceAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/mark-attendance", ct);
        if (!ok) return err!;
        var target = (AssistantServiceAuth.Str(body, "target") ?? "student").ToLowerInvariant();
        if (target is not ("student" or "teacher"))
            return Results.BadRequest(new { message = "target must be student or teacher" });
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "circleId"), out var circleId))
            return Results.BadRequest(new { message = "circleId required" });

        var rawDate = AssistantServiceAuth.Str(body, "date");
        var sessionDate = DateOnly.TryParse(rawDate, out var dt) ? dt : CairoTime.Today();
        var status = (AssistantServiceAuth.Str(body, "status") ?? "present").ToLowerInvariant();
        var note = AssistantServiceAuth.Str(body, "note");
        var approver = AssistantServiceAuth.ApproverOf(body);
        var dow = (short)sessionDate.DayOfWeek;

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var actorId = await AssistantServiceAuth.ResolveReviewerIdAsync(conn, tx, ct);

        Guid slotId = Guid.Empty;
        TimeSpan scheduledStart = TimeSpan.Zero;
        int durationMinutes = 60;
        if (Guid.TryParse(AssistantServiceAuth.Str(body, "scheduleSlotId"), out var explicitSlot))
        {
            await using var sc = new NpgsqlCommand("SELECT id, starts_at, duration_minutes FROM circle_schedule_slots WHERE id=@id AND circle_id=@cid", conn, tx);
            sc.Parameters.Add("id", NpgsqlDbType.Uuid).Value = explicitSlot;
            sc.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId;
            await using var sr = await sc.ExecuteReaderAsync(ct);
            if (await sr.ReadAsync(ct)) { slotId = sr.GetGuid(0); scheduledStart = sr.GetTimeSpan(1); durationMinutes = sr.GetInt32(2); }
        }
        if (slotId == Guid.Empty)
        {
            await using var sc = new NpgsqlCommand("""
                SELECT id, starts_at, duration_minutes FROM circle_schedule_slots
                WHERE circle_id=@cid AND is_active=TRUE
                ORDER BY (day_of_week = @dow) DESC, starts_at ASC LIMIT 1
                """, conn, tx);
            sc.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId;
            sc.Parameters.Add("dow", NpgsqlDbType.Smallint).Value = dow;
            await using var sr = await sc.ExecuteReaderAsync(ct);
            if (!await sr.ReadAsync(ct))
                return Results.Conflict(new { message = "لا يوجد موعد مسجّل لهذه الحلقة لتسجيل الحضور عليه." });
            slotId = sr.GetGuid(0); scheduledStart = sr.GetTimeSpan(1); durationMinutes = sr.GetInt32(2);
        }

        if (target == "teacher")
        {
            if (status is not ("present" or "absent" or "cancelled"))
                return Results.BadRequest(new { message = "invalid teacher attendance status" });
            if (await PayrollLocks.IsLockedAsync(conn, tx, sessionDate, ct))
                return Results.Conflict(new { message = "شهر الرواتب مقفل ولا يمكن تعديل حضور المعلمة." });

            Guid teacherId;
            decimal hourlyRate;
            await using (var tc = new NpgsqlCommand("SELECT t.id, t.hourly_rate FROM circles c JOIN teachers t ON t.id = c.teacher_id WHERE c.id=@cid AND t.is_trashed=FALSE", conn, tx))
            {
                tc.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId;
                await using var tr = await tc.ExecuteReaderAsync(ct);
                if (!await tr.ReadAsync(ct)) return Results.NotFound(new { message = "لا توجد معلمة مرتبطة بهذه الحلقة." });
                teacherId = tr.GetGuid(0); hourlyRate = tr.GetDecimal(1);
            }

            var payable = status == "present" ? Math.Round(hourlyRate * durationMinutes / 60m, 2) : 0m;
            var recId = Guid.NewGuid();
            await using (var ups = new NpgsqlCommand("""
                INSERT INTO teacher_attendance (id, schedule_slot_id, circle_id, teacher_id, session_date, scheduled_start, duration_minutes, status, hourly_rate_snapshot, payable_amount, note, marked_by)
                VALUES (@id, @slot, @cid, @tid, @dt, @st, @dur, @status, @rate, @pay, @note, @by)
                ON CONFLICT (schedule_slot_id, session_date) WHERE is_trashed = FALSE
                DO UPDATE SET status = EXCLUDED.status, payable_amount = EXCLUDED.payable_amount, note = COALESCE(EXCLUDED.note, teacher_attendance.note), marked_by = EXCLUDED.marked_by, marked_at = now()
                RETURNING id
                """, conn, tx))
            {
                ups.Parameters.Add("id", NpgsqlDbType.Uuid).Value = recId;
                ups.Parameters.Add("slot", NpgsqlDbType.Uuid).Value = slotId;
                ups.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId;
                ups.Parameters.Add("tid", NpgsqlDbType.Uuid).Value = teacherId;
                ups.Parameters.Add("dt", NpgsqlDbType.Date).Value = sessionDate;
                ups.Parameters.Add("st", NpgsqlDbType.Time).Value = scheduledStart;
                ups.Parameters.Add("dur", NpgsqlDbType.Integer).Value = durationMinutes;
                ups.Parameters.Add("status", NpgsqlDbType.Varchar).Value = status;
                ups.Parameters.Add("rate", NpgsqlDbType.Numeric).Value = hourlyRate;
                ups.Parameters.Add("pay", NpgsqlDbType.Numeric).Value = payable;
                ups.Parameters.Add("note", NpgsqlDbType.Text).Value = (object?)note ?? DBNull.Value;
                ups.Parameters.Add("by", NpgsqlDbType.Uuid).Value = actorId == Guid.Empty ? DBNull.Value : actorId;
                recId = (Guid)(await ups.ExecuteScalarAsync(ct))!;
            }
            await tx.CommitAsync(ct);
            await AuditLogWriter.WriteAsync(db, actorId == Guid.Empty ? null : actorId, approver, "assistant.teacher_attendance.mark", "teacher_attendance", recId,
                afterJson: JsonSerializer.Serialize(new { recId, teacherId, circleId, date = sessionDate.ToString("yyyy-MM-dd"), status, payable }),
                requestPath: "/api/v1/assistant/service/mark-attendance", httpMethod: "POST", canRestore: false, cancellationToken: ct);
            return Results.Ok(new { ok = true, id = recId, target = "teacher", status });
        }

        if (status is not ("present" or "absent" or "excused"))
            return Results.BadRequest(new { message = "invalid student attendance status" });
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "studentId"), out var studentId))
            return Results.BadRequest(new { message = "studentId required" });

        Guid enrollmentId;
        await using (var ec = new NpgsqlCommand("SELECT id FROM circle_enrollments WHERE student_id=@sid AND circle_id=@cid AND status='active' LIMIT 1", conn, tx))
        {
            ec.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            ec.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId;
            var raw = await ec.ExecuteScalarAsync(ct);
            if (raw is not Guid eid) return Results.NotFound(new { message = "الطالبة غير مسجّلة في هذه الحلقة." });
            enrollmentId = eid;
        }

        var stRecId = Guid.NewGuid();
        await using (var ups = new NpgsqlCommand("""
            INSERT INTO student_attendance (id, schedule_slot_id, enrollment_id, session_date, status, note, marked_by)
            VALUES (@id, @slot, @eid, @dt, @status, @note, @by)
            ON CONFLICT (schedule_slot_id, session_date, enrollment_id) WHERE is_trashed = FALSE
            DO UPDATE SET status = EXCLUDED.status, note = COALESCE(EXCLUDED.note, student_attendance.note), marked_by = EXCLUDED.marked_by, marked_at = now()
            RETURNING id
            """, conn, tx))
        {
            ups.Parameters.Add("id", NpgsqlDbType.Uuid).Value = stRecId;
            ups.Parameters.Add("slot", NpgsqlDbType.Uuid).Value = slotId;
            ups.Parameters.Add("eid", NpgsqlDbType.Uuid).Value = enrollmentId;
            ups.Parameters.Add("dt", NpgsqlDbType.Date).Value = sessionDate;
            ups.Parameters.Add("status", NpgsqlDbType.Varchar).Value = status;
            ups.Parameters.Add("note", NpgsqlDbType.Text).Value = (object?)note ?? DBNull.Value;
            ups.Parameters.Add("by", NpgsqlDbType.Uuid).Value = actorId == Guid.Empty ? DBNull.Value : actorId;
            stRecId = (Guid)(await ups.ExecuteScalarAsync(ct))!;
        }
        await tx.CommitAsync(ct);
        await AuditLogWriter.WriteAsync(db, actorId == Guid.Empty ? null : actorId, approver, "assistant.student_attendance.mark", "student_attendance", stRecId,
            afterJson: JsonSerializer.Serialize(new { id = stRecId, studentId, circleId, date = sessionDate.ToString("yyyy-MM-dd"), status }),
            requestPath: "/api/v1/assistant/service/mark-attendance", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, id = stRecId, target = "student", status });
    }

    private static async Task<IResult> AddNoteAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/add-note", ct);
        if (!ok) return err!;
        var target = (AssistantServiceAuth.Str(body, "target") ?? "student").ToLowerInvariant();
        if (target is not ("student" or "teacher")) return Results.BadRequest(new { message = "target must be student or teacher" });
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "targetId"), out var targetId))
            return Results.BadRequest(new { message = "targetId required" });
        var noteText = AssistantServiceAuth.Str(body, "noteText");
        if (string.IsNullOrWhiteSpace(noteText) || noteText.Length > 1500)
            return Results.BadRequest(new { message = "noteText required (max 1500 chars)" });

        var approver = AssistantServiceAuth.ApproverOf(body);
        var noteId = Guid.NewGuid();
        await using var conn = await db.OpenConnectionAsync(ct);
        var actorId = await AssistantServiceAuth.ResolveReviewerIdAsync(conn, null, ct);
        var sql = target == "teacher"
            ? "INSERT INTO teacher_notes (id, teacher_id, note_text, created_by) VALUES (@id, @tid, @txt, @by)"
            : "INSERT INTO student_notes (id, student_id, note_text, created_by) VALUES (@id, @tid, @txt, @by)";
        await using (var cmd = new NpgsqlCommand(sql, conn))
        {
            cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = noteId;
            cmd.Parameters.Add("tid", NpgsqlDbType.Uuid).Value = targetId;
            cmd.Parameters.Add("txt", NpgsqlDbType.Text).Value = noteText;
            cmd.Parameters.Add("by", NpgsqlDbType.Uuid).Value = actorId == Guid.Empty ? DBNull.Value : actorId;
            try { await cmd.ExecuteNonQueryAsync(ct); }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
            { return Results.NotFound(new { message = "العنصر غير موجود." }); }
        }

        var table = target == "teacher" ? "teacher_notes" : "student_notes";
        await AuditLogWriter.WriteAsync(db, actorId == Guid.Empty ? null : actorId, approver, $"assistant.{target}_note.create", table, noteId,
            afterJson: JsonSerializer.Serialize(new { noteId, target, targetId, noteText }),
            requestPath: "/api/v1/assistant/service/add-note", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, id = noteId });
    }

    private static async Task<IResult> AssignTeacherAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/assign-teacher", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "circleId"), out var circleId))
            return Results.BadRequest(new { message = "circleId required" });
        var rawTeacher = AssistantServiceAuth.Str(body, "teacherId");
        Guid? teacherId = null;
        if (!string.IsNullOrEmpty(rawTeacher))
        {
            if (!Guid.TryParse(rawTeacher, out var tid)) return Results.BadRequest(new { message = "invalid teacherId" });
            teacherId = tid;
        }

        var approver = AssistantServiceAuth.ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        if (teacherId.HasValue)
        {
            await using var tc = new NpgsqlCommand("SELECT 1 FROM teachers WHERE id=@id AND is_trashed=FALSE AND status='active'", conn);
            tc.Parameters.Add("id", NpgsqlDbType.Uuid).Value = teacherId.Value;
            if (await tc.ExecuteScalarAsync(ct) is null) return Results.NotFound(new { message = "المعلمة غير موجودة أو غير نشطة." });
        }

        string circleName;
        try
        {
            await using var upd = new NpgsqlCommand("UPDATE circles SET teacher_id=@tid, updated_at=now() WHERE id=@cid AND is_trashed=FALSE RETURNING id, name", conn);
            upd.Parameters.Add("tid", NpgsqlDbType.Uuid).Value = teacherId.HasValue ? teacherId.Value : DBNull.Value;
            upd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId;
            await using var r = await upd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return Results.NotFound(new { message = "الحلقة غير موجودة." });
            circleName = r.GetString(1);
            await r.CloseAsync();
        }
        catch (PostgresException ex) when (ex.SqlState == "23514")
        {
            return Results.Conflict(new { message = "يوجد تعارض في مواعيد المعلمة مع حلقة أخرى." });
        }

        await AuditLogWriter.WriteAsync(db, null, approver, "assistant.circle.assign_teacher", "circles", circleId,
            afterJson: JsonSerializer.Serialize(new { circleId, circleName, teacherId }),
            requestPath: "/api/v1/assistant/service/assign-teacher", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, circleId, circleName, teacherId });
    }

    private static async Task<IResult> TransferStudentAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/transfer-student", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "studentId"), out var studentId))
            return Results.BadRequest(new { message = "studentId required" });
        Guid? fromCircleId = Guid.TryParse(AssistantServiceAuth.Str(body, "fromCircleId"), out var fc) ? fc : null;
        Guid? toCircleId = Guid.TryParse(AssistantServiceAuth.Str(body, "toCircleId"), out var tc) ? tc : null;
        if (!fromCircleId.HasValue && !toCircleId.HasValue)
            return Results.BadRequest(new { message = "fromCircleId or toCircleId required" });

        var approver = AssistantServiceAuth.ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        var today = CairoTime.Today();
        if (fromCircleId.HasValue)
        {
            var endedIds = new List<Guid>();
            await using (var deact = new NpgsqlCommand("UPDATE circle_enrollments SET status='ended', ends_on=@today WHERE student_id=@sid AND circle_id=@cid AND is_trashed=FALSE AND status='active' RETURNING id", conn, tx))
            {
                deact.Parameters.Add("today", NpgsqlDbType.Date).Value = today;
                deact.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
                deact.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = fromCircleId.Value;
                await using var dr = await deact.ExecuteReaderAsync(ct);
                while (await dr.ReadAsync(ct)) endedIds.Add(dr.GetGuid(0));
            }
            foreach (var eid in endedIds)
            {
                await Dar.Common.Enrollments.EnrollmentStatusEvents.InsertAsync(conn, tx, eid, "enrollment.end", "ended", today, "نقل الطالب إلى حلقة أخرى عبر المساعد.", Guid.Empty, ct);
            }
        }

        Guid? newEnrollmentId = null;
        if (toCircleId.HasValue)
        {
            await using var exists = new NpgsqlCommand("SELECT id FROM circle_enrollments WHERE student_id=@sid AND circle_id=@cid AND is_trashed=FALSE AND status='active' LIMIT 1", conn, tx);
            exists.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            exists.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = toCircleId.Value;
            var existing = await exists.ExecuteScalarAsync(ct);
            if (existing is Guid eid)
            {
                newEnrollmentId = eid;
            }
            else
            {
                decimal rawFeeVal;
                bool isChildren;
                string? audienceGender;
                await using (var feeCmd = new NpgsqlCommand("SELECT monthly_fee, is_children, audience_gender FROM circles WHERE id=@cid AND is_trashed=FALSE", conn, tx))
                {
                    feeCmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = toCircleId.Value;
                    await using var fr = await feeCmd.ExecuteReaderAsync(ct);
                    if (!await fr.ReadAsync(ct)) { await tx.RollbackAsync(ct); return Results.NotFound(new { message = "الحلقة الهدف غير موجودة." }); }
                    rawFeeVal = fr.GetDecimal(0);
                    isChildren = fr.GetBoolean(1);
                    audienceGender = fr.IsDBNull(2) ? null : fr.GetString(2);
                }
                string? studentGender;
                await using (var stCmd = new NpgsqlCommand("SELECT gender FROM students WHERE id=@sid AND is_trashed=FALSE", conn, tx))
                {
                    stCmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
                    await using var sr = await stCmd.ExecuteReaderAsync(ct);
                    if (!await sr.ReadAsync(ct)) { await tx.RollbackAsync(ct); return Results.NotFound(new { message = "الطالب غير موجود." }); }
                    studentGender = sr.IsDBNull(0) ? null : sr.GetString(0);
                }
                if (!isChildren && audienceGender is not null && !string.Equals(audienceGender, studentGender, StringComparison.OrdinalIgnoreCase))
                {
                    await tx.RollbackAsync(ct);
                    return Results.Conflict(new { message = "نوع الطالب لا يتوافق مع فئة الحلقة الهدف." });
                }
                var rawFee = (object)rawFeeVal;
                newEnrollmentId = Guid.NewGuid();
                await using var ins = new NpgsqlCommand("INSERT INTO circle_enrollments (id, student_id, circle_id, starts_on, agreed_monthly_fee, status) VALUES (@id, @sid, @cid, @starts, @fee, 'active')", conn, tx);
                ins.Parameters.Add("id", NpgsqlDbType.Uuid).Value = newEnrollmentId.Value;
                ins.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
                ins.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = toCircleId.Value;
                ins.Parameters.Add("starts", NpgsqlDbType.Date).Value = today;
                ins.Parameters.Add("fee", NpgsqlDbType.Numeric).Value = Convert.ToDecimal(rawFee);
                await ins.ExecuteNonQueryAsync(ct);
            }
        }

        await tx.CommitAsync(ct);
        await AuditLogWriter.WriteAsync(db, null, approver, "assistant.enrollment.transfer", "circle_enrollments", newEnrollmentId ?? studentId,
            afterJson: JsonSerializer.Serialize(new { studentId, fromCircleId, toCircleId, newEnrollmentId }),
            requestPath: "/api/v1/assistant/service/transfer-student", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, studentId, fromCircleId, toCircleId });
    }
}
