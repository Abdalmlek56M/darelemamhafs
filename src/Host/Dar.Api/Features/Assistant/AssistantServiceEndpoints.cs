using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Dar.Common.Assistant;
using Dar.Common.Domain;
using Microsoft.AspNetCore.Mvc;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Assistant;

/// <summary>S-6: HMAC-signed read-only service endpoints so dar-page-assistant can read circles, students,
/// absences, arrears, and unmarked teacher sessions using the shared Assistant:Secret — zero user password stored.</summary>
public static class AssistantServiceEndpoints
{
    private const int SkewSeconds = 60;
    private const int MaxBodyBytes = 64 * 1024;
    private static readonly ConcurrentDictionary<string, long> Nonces = new();

    public static IEndpointRouteBuilder MapAssistantServiceEndpoints(this IEndpointRouteBuilder app)
    {
        var svc = app.MapGroup("/api/v1/assistant/service")
            .AllowAnonymous()
            .RequireRateLimiting("assistant-service")
            .WithMetadata(new RequestSizeLimitAttribute(MaxBodyBytes))
            .WithTags("assistant-service");
        svc.MapPost("/circles", CirclesAsync);
        svc.MapPost("/circle-students", CircleStudentsAsync);
        svc.MapPost("/students", StudentsAsync);
        svc.MapPost("/absences", AbsencesAsync);
        svc.MapPost("/arrears", ArrearsAsync);
        svc.MapPost("/teacher-unmarked", TeacherUnmarkedAsync);
        svc.MapAssistantServiceWriteEndpoints();
        return app;
    }

    internal static async Task<(bool Ok, byte[] Bytes)> ReadLimitedAsync(Stream stream, int maxBytes, CancellationToken ct)
    {
        using var ms = new MemoryStream();
        var buf = new byte[8192];
        int read;
        while ((read = await stream.ReadAsync(buf, ct)) > 0)
        {
            if (ms.Length + read > maxBytes) return (false, []);
            ms.Write(buf, 0, read);
        }
        return (true, ms.ToArray());
    }

    internal static async Task<(bool Ok, JsonElement Body, IResult? Error)> VerifySignedAsync(HttpContext http, IConfiguration config, string path, CancellationToken ct)
    {
        var secret = config["Assistant:Secret"] ?? "";
        if (secret.Length < AssistantSigner.MinSecretLength)
            return (false, default, Results.StatusCode(StatusCodes.Status404NotFound));

        var ts = http.Request.Headers["X-Dar-Ts"].ToString();
        var nonce = http.Request.Headers["X-Dar-Nonce"].ToString();
        var sig = http.Request.Headers["X-Dar-Sig"].ToString();
        if (!long.TryParse(ts, NumberStyles.None, CultureInfo.InvariantCulture, out var tsSec)
            || nonce.Length is < 16 or > 64 || sig.Length != 64)
            return (false, default, Results.StatusCode(StatusCodes.Status401Unauthorized));

        var nowSec = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (Math.Abs(nowSec - tsSec) > SkewSeconds)
            return (false, default, Results.StatusCode(StatusCodes.Status401Unauthorized));

        if (http.Request.ContentLength is > MaxBodyBytes)
            return (false, default, Results.StatusCode(StatusCodes.Status413PayloadTooLarge));
        var (fit, raw) = await ReadLimitedAsync(http.Request.Body, MaxBodyBytes, ct);
        if (!fit)
            return (false, default, Results.StatusCode(StatusCodes.Status413PayloadTooLarge));

        var expected = AssistantSigner.Sign(secret, ts, nonce, "POST", path, raw);
        var expBytes = Encoding.ASCII.GetBytes(expected);
        var gotBytes = Encoding.ASCII.GetBytes(sig.ToLowerInvariant());
        if (expBytes.Length != gotBytes.Length || !CryptographicOperations.FixedTimeEquals(expBytes, gotBytes))
            return (false, default, Results.StatusCode(StatusCodes.Status401Unauthorized));

        foreach (var kv in Nonces)
            if (nowSec - kv.Value > SkewSeconds * 2) Nonces.TryRemove(kv.Key, out _);
        if (!Nonces.TryAdd(nonce, nowSec))
            return (false, default, Results.StatusCode(StatusCodes.Status401Unauthorized));

        try
        {
            using var doc = raw.Length == 0 ? JsonDocument.Parse("{}") : JsonDocument.Parse(raw);
            return (true, doc.RootElement.Clone(), null);
        }
        catch
        {
            return (false, default, Results.StatusCode(StatusCodes.Status400BadRequest));
        }
    }

    internal static string? Str(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()?.Trim() : null;

    internal static DateOnly ParseMonth(string? raw)
    {
        if (!string.IsNullOrWhiteSpace(raw) && raw.Length >= 7
            && int.TryParse(raw[..4], out var y) && int.TryParse(raw[5..7], out var m) && m is >= 1 and <= 12)
            return new DateOnly(y, m, 1);
        var cairo = CairoTime.Today();
        return new DateOnly(cairo.Year, cairo.Month, 1);
    }

    private static string EscapeLike(string value) =>
        value.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    private static async Task<IResult> CirclesAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await VerifySignedAsync(http, config, "/api/v1/assistant/service/circles", ct);
        if (!ok) return err!;
        var search = Str(body, "search");
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT c.id, c.name, t.full_name, c.is_active
            FROM circles c
            LEFT JOIN teachers t ON t.id = c.teacher_id
            WHERE (@s IS NULL OR c.name ILIKE '%' || @s || '%' ESCAPE '\')
            ORDER BY c.is_active DESC, c.name
            LIMIT 100
            """, conn);
        cmd.Parameters.Add("s", NpgsqlDbType.Text).Value = string.IsNullOrEmpty(search) ? DBNull.Value : EscapeLike(search);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new { id = r.GetGuid(0), name = r.GetString(1), teacherName = r.IsDBNull(2) ? null : r.GetString(2), isActive = r.GetBoolean(3) });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> CircleStudentsAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await VerifySignedAsync(http, config, "/api/v1/assistant/service/circle-students", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(Str(body, "id"), out var circleId)) return Results.BadRequest();
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT s.id, s.full_name, ce.status
            FROM circle_enrollments ce
            JOIN students s ON s.id = ce.student_id
            WHERE ce.circle_id = @cid AND ce.status = 'active'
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
        var (ok, body, err) = await VerifySignedAsync(http, config, "/api/v1/assistant/service/students", ct);
        if (!ok) return err!;
        var search = Str(body, "search");
        var digits = string.IsNullOrEmpty(search) ? "" : Regex.Replace(search, "[^0-9]", "");
        var phoneNeedle = digits.Length >= 6 ? digits[^Math.Min(digits.Length, 10)..] : null;
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT id, full_name, phone, guardian_name, guardian_phone, student_code
            FROM students
            WHERE status <> 'archived'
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
        cmd.Parameters.Add("s", NpgsqlDbType.Text).Value = string.IsNullOrEmpty(search) ? DBNull.Value : EscapeLike(search);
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
        var (ok, body, err) = await VerifySignedAsync(http, config, "/api/v1/assistant/service/absences", ct);
        if (!ok) return err!;
        var mStart = ParseMonth(Str(body, "month"));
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
        var (ok, body, err) = await VerifySignedAsync(http, config, "/api/v1/assistant/service/arrears", ct);
        if (!ok) return err!;
        var mStart = ParseMonth(Str(body, "month"));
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
        var (ok, body, err) = await VerifySignedAsync(http, config, "/api/v1/assistant/service/teacher-unmarked", ct);
        if (!ok) return err!;
        var cairoToday = CairoTime.Today();
        var rawDate = Str(body, "date");
        var targetDate = DateOnly.TryParse(rawDate, out var parsed) ? parsed : cairoToday;
        var dow = (int)targetDate.DayOfWeek;

        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT t.id, t.full_name, t.phone, c.id, c.name, s.day_of_week, to_char(s.starts_at, 'HH24:MI')
            FROM circle_schedule_slots s
            JOIN circles c ON c.id = s.circle_id AND c.is_active = TRUE
            JOIN teachers t ON t.id = c.teacher_id AND t.status = 'active'
            WHERE s.is_active = TRUE AND s.day_of_week = @dow
              AND NOT EXISTS (
                SELECT 1 FROM teacher_attendance ta
                WHERE ta.schedule_slot_id = s.id AND ta.session_date = @dt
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
