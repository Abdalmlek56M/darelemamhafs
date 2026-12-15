using System.Text.RegularExpressions;
using Dar.Common.Domain;
using Microsoft.AspNetCore.Mvc;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Assistant;

/// <summary>HMAC-signed core read endpoints for dar-page-assistant (circles, students, absences, arrears, unmarked teachers).</summary>
public static class AssistantServiceEndpoints
{
    public static IEndpointRouteBuilder MapAssistantServiceEndpoints(this IEndpointRouteBuilder app)
    {
        var svc = app.MapGroup("/api/v1/assistant/service")
            .AllowAnonymous()
            .RequireRateLimiting("assistant-service")
            .WithMetadata(new RequestSizeLimitAttribute(AssistantServiceAuth.MaxBodyBytes))
            .WithTags("assistant-service");

        svc.MapPost("/circles", CirclesAsync);
        svc.MapPost("/circle-students", CircleStudentsAsync);
        svc.MapPost("/students", StudentsAsync);
        svc.MapPost("/absences", AbsencesAsync);
        svc.MapPost("/arrears", ArrearsAsync);
        svc.MapPost("/teacher-unmarked", TeacherUnmarkedAsync);
        svc.MapAssistantServiceOpsReadEndpoints();
        svc.MapAssistantServiceWriteEndpoints();
        svc.MapAssistantServiceOpsWriteEndpoints();
        svc.MapAssistantServiceAdminWriteEndpoints();
        return app;
    }

    private static async Task<IResult> CirclesAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/circles", ct);
        if (!ok) return err!;
        var search = AssistantServiceAuth.Str(body, "search");
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT c.id, c.name, t.full_name, c.is_active
            FROM circles c
            LEFT JOIN teachers t ON t.id = c.teacher_id
            WHERE c.is_trashed = FALSE AND (@s IS NULL OR c.name ILIKE '%' || @s || '%' ESCAPE '\')
            ORDER BY c.is_active DESC, c.name
            LIMIT 100
            """, conn);
        cmd.Parameters.Add("s", NpgsqlDbType.Text).Value = string.IsNullOrEmpty(search) ? DBNull.Value : AssistantServiceAuth.EscapeLike(search);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new { id = r.GetGuid(0), name = r.GetString(1), teacherName = r.IsDBNull(2) ? null : r.GetString(2), isActive = r.GetBoolean(3) });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> CircleStudentsAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/circle-students", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "id"), out var circleId)) return Results.BadRequest();
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT s.id, s.full_name, ce.status
            FROM circle_enrollments ce
            JOIN students s ON s.id = ce.student_id
            WHERE ce.circle_id = @cid AND ce.status = 'active' AND ce.is_trashed = FALSE AND s.is_trashed = FALSE
            ORDER BY s.full_name
            LIMIT 200
            """, conn);
        cmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new { studentId = r.GetGuid(0), studentName = r.GetString(1), enrollmentStatus = r.GetString(2) });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> StudentsAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/students", ct);
        if (!ok) return err!;
        var search = AssistantServiceAuth.Str(body, "search");
        var digits = string.IsNullOrEmpty(search) ? "" : Regex.Replace(search, "[^0-9]", "");
        var phoneNeedle = digits.Length >= 6 ? digits[^Math.Min(digits.Length, 10)..] : null;
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT id, full_name, phone, guardian_name, guardian_phone, student_code
            FROM students
            WHERE is_trashed = FALSE AND status <> 'archived'
              AND (@s IS NULL
                   OR full_name ILIKE '%' || @s || '%' ESCAPE '\'
                   OR student_code ILIKE '%' || @s || '%' ESCAPE '\'
                   OR (@p IS NOT NULL AND (
                       regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') LIKE '%' || @p
                       OR regexp_replace(COALESCE(guardian_phone, ''), '[^0-9]', '', 'g') LIKE '%' || @p
                   )))
            ORDER BY full_name
            LIMIT 50
            """, conn);
        cmd.Parameters.Add("s", NpgsqlDbType.Text).Value = string.IsNullOrEmpty(search) ? DBNull.Value : AssistantServiceAuth.EscapeLike(search);
        cmd.Parameters.Add("p", NpgsqlDbType.Text).Value = (object?)phoneNeedle ?? DBNull.Value;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new
            {
                id = r.GetGuid(0),
                fullName = r.GetString(1),
                phone = r.IsDBNull(2) ? null : r.GetString(2),
                guardianName = r.IsDBNull(3) ? null : r.GetString(3),
                guardianPhone = r.IsDBNull(4) ? null : r.GetString(4),
                studentCode = r.IsDBNull(5) ? null : r.GetString(5),
            });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> AbsencesAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/absences", ct);
        if (!ok) return err!;
        var mStart = AssistantServiceAuth.ParseMonth(AssistantServiceAuth.Str(body, "month"));
        var mEnd = mStart.AddMonths(1);
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT s.id, s.full_name, c.name, to_char(sa.session_date, 'YYYY-MM-DD'), sa.status
            FROM student_attendance sa
            JOIN circle_enrollments ce ON ce.id = sa.enrollment_id
            JOIN students s ON s.id = ce.student_id
            JOIN circles c ON c.id = ce.circle_id
            WHERE sa.is_trashed = FALSE AND sa.status = 'absent'
              AND sa.session_date >= @mStart AND sa.session_date < @mEnd
            ORDER BY sa.session_date DESC
            LIMIT 500
            """, conn);
        cmd.Parameters.Add("mStart", NpgsqlDbType.Date).Value = mStart;
        cmd.Parameters.Add("mEnd", NpgsqlDbType.Date).Value = mEnd;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new { studentId = r.GetGuid(0), studentName = r.GetString(1), circleName = r.GetString(2), sessionDate = r.GetString(3), status = r.GetString(4) });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> ArrearsAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/arrears", ct);
        if (!ok) return err!;
        var mStart = AssistantServiceAuth.ParseMonth(AssistantServiceAuth.Str(body, "month"));
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT s.id, s.full_name, c.name, mc.amount_due, COALESCE(SUM(p.amount), 0) AS paid
            FROM monthly_charges mc
            JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
            JOIN students s ON s.id = ce.student_id
            JOIN circles c ON c.id = ce.circle_id
            LEFT JOIN payments p ON p.monthly_charge_id = mc.id AND p.voided_at IS NULL AND p.is_trashed = FALSE
            WHERE mc.billing_month = @mStart AND mc.voided_at IS NULL AND mc.is_trashed = FALSE
            GROUP BY s.id, s.full_name, c.name, mc.id, mc.amount_due
            HAVING mc.amount_due > COALESCE(SUM(p.amount), 0)
            ORDER BY (mc.amount_due - COALESCE(SUM(p.amount), 0)) DESC
            LIMIT 500
            """, conn);
        cmd.Parameters.Add("mStart", NpgsqlDbType.Date).Value = mStart;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new { studentId = r.GetGuid(0), studentName = r.GetString(1), circleName = r.GetString(2), amountDue = r.GetDecimal(3), paidAmount = r.GetDecimal(4) });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> TeacherUnmarkedAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/teacher-unmarked", ct);
        if (!ok) return err!;
        var cairoToday = CairoTime.Today();
        var rawDate = AssistantServiceAuth.Str(body, "date");
        var targetDate = DateOnly.TryParse(rawDate, out var parsed) ? parsed : cairoToday;
        var dow = (int)targetDate.DayOfWeek;

        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT t.id, t.full_name, t.phone, c.id, c.name, s.day_of_week, to_char(s.starts_at, 'HH24:MI')
            FROM circle_schedule_slots s
            JOIN circles c ON c.id = s.circle_id AND c.is_active = TRUE AND c.is_trashed = FALSE
            JOIN teachers t ON t.id = c.teacher_id AND t.status = 'active' AND t.is_trashed = FALSE
            WHERE s.is_active = TRUE AND s.is_trashed = FALSE AND s.day_of_week = @dow
              AND NOT EXISTS (
                SELECT 1 FROM teacher_attendance ta
                WHERE ta.schedule_slot_id = s.id AND ta.session_date = @dt AND ta.is_trashed = FALSE
              )
            ORDER BY s.starts_at, t.full_name
            LIMIT 100
            """, conn);
        cmd.Parameters.Add("dow", NpgsqlDbType.Smallint).Value = (short)dow;
        cmd.Parameters.Add("dt", NpgsqlDbType.Date).Value = targetDate;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new
            {
                teacherId = r.GetGuid(0),
                teacherName = r.GetString(1),
                teacherPhone = r.IsDBNull(2) ? null : r.GetString(2),
                circleId = r.GetGuid(3),
                circleName = r.GetString(4),
                dayOfWeek = r.GetInt16(5),
                startsAt = r.GetString(6),
                sessionDate = targetDate.ToString("yyyy-MM-dd"),
            });
        return Results.Ok(new { date = targetDate.ToString("yyyy-MM-dd"), items = list });
    }
}
