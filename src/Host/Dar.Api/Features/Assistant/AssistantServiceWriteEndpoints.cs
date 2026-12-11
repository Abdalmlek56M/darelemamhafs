using System.Security.Cryptography;
using System.Text.Json;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Assistant;

/// <summary>HMAC-signed write endpoints for the school assistant (executed ONLY after explicit admin approval
/// in the Dar Approvals Queue). All mutations are atomic and validated on the server.</summary>
public static class AssistantServiceWriteEndpoints
{
    public static IEndpointRouteBuilder MapAssistantServiceWriteEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/v1/assistant/service/create-student", CreateStudentAsync).AllowAnonymous().WithTags("assistant-service");
        app.MapPost("/api/v1/assistant/service/create-circle", CreateCircleAsync).AllowAnonymous().WithTags("assistant-service");
        app.MapPost("/api/v1/assistant/service/enroll", EnrollAsync).AllowAnonymous().WithTags("assistant-service");
        app.MapPost("/api/v1/assistant/service/record-payment", RecordPaymentAsync).AllowAnonymous().WithTags("assistant-service");
        app.MapPost("/api/v1/assistant/service/review-request", ReviewRequestAsync).AllowAnonymous().WithTags("assistant-service");
        return app;
    }

    private static string Code(string prefix) => $"{prefix}-{DateTime.UtcNow:yyMMdd}-{Convert.ToHexString(RandomNumberGenerator.GetBytes(3))}";
    private static decimal? Dec(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var d) ? d : null;

    private static async Task<IResult> CreateStudentAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceEndpoints.VerifySignedAsync(http, config, "/api/v1/assistant/service/create-student", ct);
        if (!ok) return err!;
        var fullName = AssistantServiceEndpoints.Str(body, "fullName");
        if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 180) return Results.BadRequest(new { message = "fullName required" });

        var id = Guid.NewGuid();
        var code = Code("ST");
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
        return Results.Ok(new { id = r.GetGuid(0), studentCode = r.GetString(1), fullName = r.GetString(2) });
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
        return Results.Ok(new { id = r.GetGuid(0), circleCode = r.GetString(1), name = r.GetString(2), isActive = true });
    }

    private static async Task<IResult> EnrollAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceEndpoints.VerifySignedAsync(http, config, "/api/v1/assistant/service/enroll", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceEndpoints.Str(body, "studentId"), out var studentId)
            || !Guid.TryParse(AssistantServiceEndpoints.Str(body, "circleId"), out var circleId))
            return Results.BadRequest(new { message = "studentId and circleId required" });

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

        await using var ins = new NpgsqlCommand("""
            INSERT INTO circle_enrollments (id, student_id, circle_id, agreed_monthly_fee, status)
            VALUES (@id, @s, @c, @fee, 'active')
            """, conn);
        ins.Parameters.Add("id", NpgsqlDbType.Uuid).Value = Guid.NewGuid();
        ins.Parameters.Add("s", NpgsqlDbType.Uuid).Value = studentId;
        ins.Parameters.Add("c", NpgsqlDbType.Uuid).Value = circleId;
        ins.Parameters.Add("fee", NpgsqlDbType.Numeric).Value = fee;
        await ins.ExecuteNonQueryAsync(ct);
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

        await using var conn = await db.OpenConnectionAsync(ct);
        Guid? chargeId = null;
        await using (var find = new NpgsqlCommand("""
            SELECT mc.id
            FROM monthly_charges mc
            JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
            WHERE ce.student_id = @sid AND mc.billing_month = @m
            ORDER BY mc.created_at DESC
            LIMIT 1
            """, conn))
        {
            find.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            find.Parameters.Add("m", NpgsqlDbType.Date).Value = month;
            var found = await find.ExecuteScalarAsync(ct);
            if (found is Guid g) chargeId = g;
        }

        if (chargeId is null)
        {
            await using var enrollCmd = new NpgsqlCommand("SELECT id, agreed_monthly_fee FROM circle_enrollments WHERE student_id=@sid AND status='active' ORDER BY created_at DESC LIMIT 1", conn);
            enrollCmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await using var er = await enrollCmd.ExecuteReaderAsync(ct);
            if (!await er.ReadAsync(ct)) return Results.NotFound(new { message = "no active enrollment for student" });
            var enrollId = er.GetGuid(0);
            var due = er.GetDecimal(1);
            await er.CloseAsync();

            var newCharge = Guid.NewGuid();
            await using var insCharge = new NpgsqlCommand("INSERT INTO monthly_charges (id, enrollment_id, billing_month, amount_due) VALUES (@id, @eid, @m, @due)", conn);
            insCharge.Parameters.Add("id", NpgsqlDbType.Uuid).Value = newCharge;
            insCharge.Parameters.Add("eid", NpgsqlDbType.Uuid).Value = enrollId;
            insCharge.Parameters.Add("m", NpgsqlDbType.Date).Value = month;
            insCharge.Parameters.Add("due", NpgsqlDbType.Numeric).Value = due > 0 ? due : amount;
            await insCharge.ExecuteNonQueryAsync(ct);
            chargeId = newCharge;
        }

        var paymentId = Guid.NewGuid();
        await using var pay = new NpgsqlCommand("INSERT INTO payments (id, monthly_charge_id, amount, method, note) VALUES (@id, @cid, @amt, @method, @note)", conn);
        pay.Parameters.Add("id", NpgsqlDbType.Uuid).Value = paymentId;
        pay.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = chargeId.Value;
        pay.Parameters.Add("amt", NpgsqlDbType.Numeric).Value = amount;
        pay.Parameters.Add("method", NpgsqlDbType.Varchar).Value = method[..Math.Min(method.Length, 30)];
        pay.Parameters.Add("note", NpgsqlDbType.Text).Value = note;
        await pay.ExecuteNonQueryAsync(ct);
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

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            UPDATE attendance_requests
            SET status = @st, reviewed_at = now(), review_note = COALESCE(@note, review_note)
            WHERE id = @id AND status = 'pending'
            """, conn);
        cmd.Parameters.Add("st", NpgsqlDbType.Varchar).Value = decision;
        cmd.Parameters.Add("note", NpgsqlDbType.Text).Value = (object?)AssistantServiceEndpoints.Str(body, "note") ?? DBNull.Value;
        cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = requestId;
        var updated = await cmd.ExecuteNonQueryAsync(ct);
        return updated == 0 ? Results.NotFound(new { message = "pending request not found" }) : Results.Ok(new { ok = true, status = decision });
    }
}
