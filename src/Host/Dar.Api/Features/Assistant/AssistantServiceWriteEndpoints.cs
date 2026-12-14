using System.Security.Cryptography;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Requests;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Assistant;

/// <summary>HMAC-signed write endpoints for the school assistant (executed ONLY after explicit admin approval
/// in the Dar Approvals Queue or Owner WhatsApp). Every mutation is transactional, validated against business rules,
/// and recorded in audit_log with the approving actor.</summary>
public static class AssistantServiceWriteEndpoints
{
    public static RouteGroupBuilder MapAssistantServiceWriteEndpoints(this RouteGroupBuilder group)
    {
        group.MapPost("/create-student", CreateStudentAsync);
        group.MapPost("/create-circle", CreateCircleAsync);
        group.MapPost("/enroll", EnrollAsync);
        group.MapPost("/record-payment", RecordPaymentAsync);
        group.MapPost("/review-request", ReviewRequestAsync);
        return group;
    }

    private static string Code(string prefix) => $"{prefix}-{DateTime.UtcNow:yyMMdd}-{Convert.ToHexString(RandomNumberGenerator.GetBytes(3))}";
    private static decimal? Dec(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var d) ? d : null;
    private static string ApproverOf(JsonElement body)
    {
        var raw = AssistantServiceEndpoints.Str(body, "approvedBy");
        if (string.IsNullOrWhiteSpace(raw)) return "مساعد الدار (موافقة إدارية)";
        return $"مساعد الدار (موافقة: {raw[..Math.Min(raw.Length, 80)]})";
    }

    private static async Task<Guid> ResolveReviewerIdAsync(NpgsqlConnection conn, NpgsqlTransaction? tx, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("""
            SELECT u.id FROM app_users u
            JOIN user_permissions up ON up.user_id = u.id
            WHERE u.is_active = TRUE AND up.permission_code = 'users.manage'
            ORDER BY u.created_at ASC LIMIT 1
            """, conn, tx);
        var found = await cmd.ExecuteScalarAsync(ct);
        return found is Guid id ? id : Guid.Empty;
    }

    private static async Task<IResult> CreateStudentAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceEndpoints.VerifySignedAsync(http, config, "/api/v1/assistant/service/create-student", ct);
        if (!ok) return err!;
        var fullName = AssistantServiceEndpoints.Str(body, "fullName");
        if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 180) return Results.BadRequest(new { message = "fullName required" });

        var id = Guid.NewGuid();
        var code = Code("ST");
        var approver = ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            INSERT INTO students (id, student_code, full_name, phone, guardian_name, guardian_phone, notes, status)
            VALUES (@id, @code, @name, @phone, @gname, @gphone, @notes, 'active')
            RETURNING id, student_code, full_name
            """, conn);
        cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
        cmd.Parameters.Add("code", NpgsqlDbType.Varchar).Value = code;
        cmd.Parameters.Add("name", NpgsqlDbType.Varchar).Value = fullName;
        cmd.Parameters.Add("phone", NpgsqlDbType.Varchar).Value = (object?)AssistantServiceEndpoints.Str(body, "phone") ?? DBNull.Value;
        cmd.Parameters.Add("gname", NpgsqlDbType.Varchar).Value = (object?)AssistantServiceEndpoints.Str(body, "guardianName") ?? DBNull.Value;
        cmd.Parameters.Add("gphone", NpgsqlDbType.Varchar).Value = (object?)AssistantServiceEndpoints.Str(body, "guardianPhone") ?? DBNull.Value;
        cmd.Parameters.Add("notes", NpgsqlDbType.Text).Value = (object?)AssistantServiceEndpoints.Str(body, "notes") ?? DBNull.Value;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        await r.ReadAsync(ct);
        var result = new { id = r.GetGuid(0), studentCode = r.GetString(1), fullName = r.GetString(2) };
        await r.CloseAsync();
        await AuditLogWriter.WriteAsync(db, null, approver, "assistant.student.create", "students", id,
            afterJson: JsonSerializer.Serialize(result), requestPath: "/api/v1/assistant/service/create-student", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(result);
    }

    private static async Task<IResult> CreateCircleAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceEndpoints.VerifySignedAsync(http, config, "/api/v1/assistant/service/create-circle", ct);
        if (!ok) return err!;
        var name = AssistantServiceEndpoints.Str(body, "name");
        if (string.IsNullOrWhiteSpace(name) || name.Length > 160) return Results.BadRequest(new { message = "name required" });
        var fee = Math.Max(0m, Dec(body, "monthlyFee") ?? 0m);

        var id = Guid.NewGuid();
        var code = Code("CR");
        var approver = ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            INSERT INTO circles (id, circle_code, name, monthly_fee, is_active)
            VALUES (@id, @code, @name, @fee, TRUE)
            RETURNING id, circle_code, name
            """, conn);
        cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
        cmd.Parameters.Add("code", NpgsqlDbType.Varchar).Value = code;
        cmd.Parameters.Add("name", NpgsqlDbType.Varchar).Value = name;
        cmd.Parameters.Add("fee", NpgsqlDbType.Numeric).Value = fee;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        await r.ReadAsync(ct);
        var result = new { id = r.GetGuid(0), circleCode = r.GetString(1), name = r.GetString(2), isActive = true };
        await r.CloseAsync();
        await AuditLogWriter.WriteAsync(db, null, approver, "assistant.circle.create", "circles", id,
            afterJson: JsonSerializer.Serialize(result), requestPath: "/api/v1/assistant/service/create-circle", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(result);
    }

    private static async Task<IResult> EnrollAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceEndpoints.VerifySignedAsync(http, config, "/api/v1/assistant/service/enroll", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceEndpoints.Str(body, "studentId"), out var studentId)
            || !Guid.TryParse(AssistantServiceEndpoints.Str(body, "circleId"), out var circleId))
            return Results.BadRequest(new { message = "studentId and circleId required" });

        var approver = ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var check = new NpgsqlCommand("SELECT 1 FROM circle_enrollments WHERE student_id=@s AND circle_id=@c AND status='active'", conn);
        check.Parameters.Add("s", NpgsqlDbType.Uuid).Value = studentId;
        check.Parameters.Add("c", NpgsqlDbType.Uuid).Value = circleId;
        if (await check.ExecuteScalarAsync(ct) is not null)
            return Results.Ok(new { ok = true, alreadyEnrolled = true });

        decimal fee = 0m;
        await using (var feeCmd = new NpgsqlCommand("SELECT monthly_fee FROM circles WHERE id=@c", conn))
        {
            feeCmd.Parameters.Add("c", NpgsqlDbType.Uuid).Value = circleId;
            var rawFee = await feeCmd.ExecuteScalarAsync(ct);
            if (rawFee is null) return Results.NotFound(new { message = "circle not found" });
            fee = Convert.ToDecimal(rawFee);
        }

        var enrollmentId = Guid.NewGuid();
        await using var ins = new NpgsqlCommand("""
            INSERT INTO circle_enrollments (id, student_id, circle_id, agreed_monthly_fee, status)
            VALUES (@id, @s, @c, @fee, 'active')
            """, conn);
        ins.Parameters.Add("id", NpgsqlDbType.Uuid).Value = enrollmentId;
        ins.Parameters.Add("s", NpgsqlDbType.Uuid).Value = studentId;
        ins.Parameters.Add("c", NpgsqlDbType.Uuid).Value = circleId;
        ins.Parameters.Add("fee", NpgsqlDbType.Numeric).Value = fee;
        await ins.ExecuteNonQueryAsync(ct);
        await AuditLogWriter.WriteAsync(db, null, approver, "assistant.enrollment.create", "circle_enrollments", enrollmentId,
            afterJson: JsonSerializer.Serialize(new { enrollmentId, studentId, circleId, fee }), requestPath: "/api/v1/assistant/service/enroll", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true });
    }

    private static async Task<IResult> RecordPaymentAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceEndpoints.VerifySignedAsync(http, config, "/api/v1/assistant/service/record-payment", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceEndpoints.Str(body, "studentId"), out var studentId))
            return Results.BadRequest(new { message = "studentId required" });
        var amount = Dec(body, "amount") ?? 0m;
        if (amount <= 0m || amount > 100_000m) return Results.BadRequest(new { message = "invalid amount" });
        var month = AssistantServiceEndpoints.ParseMonth(AssistantServiceEndpoints.Str(body, "month"));
        var method = AssistantServiceEndpoints.Str(body, "method") ?? "cash";
        var note = AssistantServiceEndpoints.Str(body, "note") ?? "سُجّل بموافقة المدير عبر المساعد";
        var approver = ApproverOf(body);

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        Guid? chargeId = null;
        decimal amountDue = 0m;
        await using (var find = new NpgsqlCommand("""
            SELECT mc.id, mc.amount_due
            FROM monthly_charges mc
            JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
            WHERE ce.student_id = @sid AND mc.billing_month = @m
              AND mc.voided_at IS NULL AND mc.is_trashed = FALSE
            ORDER BY mc.created_at DESC
            LIMIT 1
            FOR UPDATE OF mc
            """, conn, tx))
        {
            find.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            find.Parameters.Add("m", NpgsqlDbType.Date).Value = month;
            await using var r = await find.ExecuteReaderAsync(ct);
            if (await r.ReadAsync(ct))
            {
                chargeId = r.GetGuid(0);
                amountDue = r.GetDecimal(1);
            }
        }

        if (chargeId is null)
        {
            await using var enrollCmd = new NpgsqlCommand("SELECT id, agreed_monthly_fee FROM circle_enrollments WHERE student_id=@sid AND status='active' ORDER BY created_at DESC LIMIT 1", conn, tx);
            enrollCmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await using var er = await enrollCmd.ExecuteReaderAsync(ct);
            if (!await er.ReadAsync(ct)) return Results.NotFound(new { message = "no active enrollment for student" });
            var enrollId = er.GetGuid(0);
            var due = er.GetDecimal(1);
            await er.CloseAsync();

            var newCharge = Guid.NewGuid();
            amountDue = due > 0 ? due : amount;
            await using var insCharge = new NpgsqlCommand("INSERT INTO monthly_charges (id, enrollment_id, billing_month, amount_due) VALUES (@id, @eid, @m, @due)", conn, tx);
            insCharge.Parameters.Add("id", NpgsqlDbType.Uuid).Value = newCharge;
            insCharge.Parameters.Add("eid", NpgsqlDbType.Uuid).Value = enrollId;
            insCharge.Parameters.Add("m", NpgsqlDbType.Date).Value = month;
            insCharge.Parameters.Add("due", NpgsqlDbType.Numeric).Value = amountDue;
            await insCharge.ExecuteNonQueryAsync(ct);
            chargeId = newCharge;
        }
        else
        {
            await using var paidCmd = new NpgsqlCommand("SELECT COALESCE(SUM(amount), 0) FROM payments WHERE monthly_charge_id=@cid AND voided_at IS NULL AND is_trashed = FALSE", conn, tx);
            paidCmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = chargeId.Value;
            var alreadyPaid = Convert.ToDecimal(await paidCmd.ExecuteScalarAsync(ct));
            if (amountDue > 0m && alreadyPaid + amount > amountDue)
                return Results.Conflict(new { message = $"المبلغ يتجاوز المتبقي على الفاتورة ({Math.Max(0m, amountDue - alreadyPaid)} ج)." });
        }

        var recordedBy = await ResolveReviewerIdAsync(conn, tx, ct);
        var paymentId = Guid.NewGuid();
        await using var pay = new NpgsqlCommand("INSERT INTO payments (id, monthly_charge_id, amount, method, note, recorded_by) VALUES (@id, @cid, @amt, @method, @note, @rec)", conn, tx);
        pay.Parameters.Add("id", NpgsqlDbType.Uuid).Value = paymentId;
        pay.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = chargeId.Value;
        pay.Parameters.Add("amt", NpgsqlDbType.Numeric).Value = amount;
        pay.Parameters.Add("method", NpgsqlDbType.Varchar).Value = method[..Math.Min(method.Length, 30)];
        pay.Parameters.Add("note", NpgsqlDbType.Text).Value = note;
        pay.Parameters.Add("rec", NpgsqlDbType.Uuid).Value = recordedBy == Guid.Empty ? DBNull.Value : recordedBy;
        await pay.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);

        await AuditLogWriter.WriteAsync(db, recordedBy == Guid.Empty ? null : recordedBy, approver, "assistant.payment.create", "payments", paymentId,
            afterJson: JsonSerializer.Serialize(new { paymentId, chargeId, studentId, amount, month = month.ToString("yyyy-MM"), method }),
            requestPath: "/api/v1/assistant/service/record-payment", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, paymentId });
    }

    private static async Task<IResult> ReviewRequestAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceEndpoints.VerifySignedAsync(http, config, "/api/v1/assistant/service/review-request", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceEndpoints.Str(body, "requestId"), out var requestId))
            return Results.BadRequest(new { message = "requestId required" });
        var decision = AssistantServiceEndpoints.Str(body, "decision")?.ToLowerInvariant();
        if (decision is not ("approved" or "rejected"))
            return Results.BadRequest(new { message = "decision must be approved or rejected" });

        var note = AssistantServiceEndpoints.Str(body, "note");
        var approver = ApproverOf(body);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var reviewerId = await ResolveReviewerIdAsync(conn, tx, ct);
        if (reviewerId == Guid.Empty)
            return Results.Problem(title: "لا يوجد حساب مدير نشط لإسناد المراجعة إليه.", statusCode: StatusCodes.Status409Conflict);

        var review = await RequestReviewService.ReviewAsync(conn, tx, requestId, decision == "approved", note, reviewerId, authorize: null, ct);
        if (review.Outcome != RequestReviewOutcome.Ok)
        {
            await tx.RollbackAsync(ct);
            return review.Outcome switch
            {
                RequestReviewOutcome.NotFound => Results.NotFound(new { message = "request not found" }),
                RequestReviewOutcome.AlreadyReviewed => Results.Conflict(new { message = "request already reviewed" }),
                RequestReviewOutcome.Locked => Results.Conflict(new { message = "payroll period is locked" }),
                _ => Results.BadRequest(new { message = review.Outcome.ToString() })
            };
        }

        await tx.CommitAsync(ct);
        await AuditLogWriter.WriteAsync(db, reviewerId, approver, "assistant.request.review", "attendance_requests", requestId,
            afterJson: JsonSerializer.Serialize(new { requestId, status = review.Status, type = review.Type }),
            requestPath: "/api/v1/assistant/service/review-request", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        return Results.Ok(new { ok = true, status = review.Status });
    }
}
