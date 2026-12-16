using System.Text.Json;
using Dar.Common.Domain;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Assistant;

/// <summary>HMAC-signed supervisor &amp; admin operational read endpoints (teachers, schedule, pending requests,
/// finance summary, notes, live sessions radar, unlinked self-registered users).</summary>
internal static class AssistantServiceOpsReadEndpoints
{
    internal static RouteGroupBuilder MapAssistantServiceOpsReadEndpoints(this RouteGroupBuilder group)
    {
        group.MapPost("/teachers", TeachersAsync);
        group.MapPost("/schedule", ScheduleAsync);
        group.MapPost("/pending-requests", PendingRequestsAsync);
        group.MapPost("/finance-summary", FinanceSummaryAsync);
        group.MapPost("/teacher-notes", TeacherNotesAsync);
        group.MapPost("/live-sessions", LiveSessionsAsync);
        group.MapPost("/unlinked-users", UnlinkedUsersAsync);
        return group;
    }

    private static async Task<IResult> TeachersAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/teachers", ct);
        if (!ok) return err!;
        var search = AssistantServiceAuth.Str(body, "search");
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT t.id, t.teacher_code, t.full_name, t.phone, t.status, t.hourly_rate,
                   (SELECT COUNT(*) FROM circles c WHERE c.teacher_id = t.id AND c.is_active = TRUE AND c.is_trashed = FALSE) AS circles_count
            FROM teachers t
            WHERE t.is_trashed = FALSE AND t.status <> 'archived'
              AND (@s IS NULL OR t.full_name ILIKE '%' || @s || '%' ESCAPE '\' OR t.phone ILIKE '%' || @s || '%' ESCAPE '\')
            ORDER BY t.status = 'active' DESC, t.full_name
            LIMIT 100
            """, conn);
        cmd.Parameters.Add("s", NpgsqlDbType.Text).Value = string.IsNullOrEmpty(search) ? DBNull.Value : AssistantServiceAuth.EscapeLike(search);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new
            {
                id = r.GetGuid(0), teacherCode = r.GetString(1), fullName = r.GetString(2),
                phone = r.IsDBNull(3) ? null : r.GetString(3), status = r.GetString(4),
                hourlyRate = r.GetDecimal(5), circlesCount = r.GetInt64(6),
            });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> ScheduleAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/schedule", ct);
        if (!ok) return err!;
        short? dow = null;
        if (body.TryGetProperty("dayOfWeek", out var dowEl) && dowEl.ValueKind == JsonValueKind.Number && dowEl.TryGetInt32(out var d) && d is >= 0 and <= 6)
            dow = (short)d;
        Guid? circleId = Guid.TryParse(AssistantServiceAuth.Str(body, "circleId"), out var cid) ? cid : null;

        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT s.id, c.id, c.name, t.id, t.full_name, t.phone, s.day_of_week, to_char(s.starts_at, 'HH24:MI'), s.duration_minutes
            FROM circle_schedule_slots s
            JOIN circles c ON c.id = s.circle_id AND c.is_active = TRUE AND c.is_trashed = FALSE
            LEFT JOIN teachers t ON t.id = c.teacher_id AND t.is_trashed = FALSE
            WHERE s.is_active = TRUE AND s.is_trashed = FALSE
              AND (@dow IS NULL OR s.day_of_week = @dow)
              AND (@cid IS NULL OR c.id = @cid)
            ORDER BY s.day_of_week, s.starts_at, c.name
            LIMIT 200
            """, conn);
        cmd.Parameters.Add("dow", NpgsqlDbType.Smallint).Value = dow.HasValue ? dow.Value : DBNull.Value;
        cmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId.HasValue ? circleId.Value : DBNull.Value;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new
            {
                slotId = r.GetGuid(0), circleId = r.GetGuid(1), circleName = r.GetString(2),
                teacherId = r.IsDBNull(3) ? (Guid?)null : r.GetGuid(3),
                teacherName = r.IsDBNull(4) ? null : r.GetString(4),
                teacherPhone = r.IsDBNull(5) ? null : r.GetString(5),
                dayOfWeek = r.GetInt16(6), startsAt = r.GetString(7), durationMinutes = r.GetInt32(8),
            });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> PendingRequestsAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/pending-requests", ct);
        if (!ok) return err!;
        var status = AssistantServiceAuth.Str(body, "status") is "approved" or "rejected" or "all" ? AssistantServiceAuth.Str(body, "status")! : "pending";
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT ar.id, ar.request_type, ar.status, t.full_name, c.name,
                   to_char(ar.request_date, 'YYYY-MM-DD'), ar.reason, ar.review_note,
                   to_char(ar.created_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI')
            FROM attendance_requests ar
            JOIN teachers t ON t.id = ar.teacher_id
            JOIN circles c ON c.id = ar.circle_id
            WHERE ar.is_trashed = FALSE AND (@st = 'all' OR ar.status = @st)
            ORDER BY ar.created_at DESC
            LIMIT 60
            """, conn);
        cmd.Parameters.Add("st", NpgsqlDbType.Varchar).Value = status;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new
            {
                id = r.GetGuid(0), requestType = r.GetString(1), status = r.GetString(2),
                teacherName = r.GetString(3), circleName = r.GetString(4),
                requestDate = r.IsDBNull(5) ? null : r.GetString(5), reason = r.GetString(6),
                reviewNote = r.IsDBNull(7) ? null : r.GetString(7), createdAt = r.GetString(8),
            });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> FinanceSummaryAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/finance-summary", ct);
        if (!ok) return err!;
        var mStart = AssistantServiceAuth.ParseMonth(AssistantServiceAuth.Str(body, "month"));
        var mEnd = mStart.AddMonths(1);
        await using var conn = await db.OpenConnectionAsync(ct);

        decimal totalDue = 0m, totalPaid = 0m, operatingExp = 0m, adExp = 0m, teacherPay = 0m;
        long paidCount = 0, unpaidCount = 0;

        await using (var cmd = new NpgsqlCommand("""
            WITH charges AS (
                SELECT mc.id, mc.amount_due,
                       COALESCE(SUM(p.amount) FILTER (WHERE p.voided_at IS NULL AND p.is_trashed = FALSE), 0) AS paid
                FROM monthly_charges mc
                LEFT JOIN payments p ON p.monthly_charge_id = mc.id
                WHERE mc.billing_month = @mStart AND mc.voided_at IS NULL AND mc.is_trashed = FALSE
                GROUP BY mc.id, mc.amount_due
            )
            SELECT COALESCE(SUM(amount_due), 0), COALESCE(SUM(paid), 0),
                   COUNT(*) FILTER (WHERE paid >= amount_due AND amount_due > 0),
                   COUNT(*) FILTER (WHERE amount_due > paid)
            FROM charges
            """, conn))
        {
            cmd.Parameters.Add("mStart", NpgsqlDbType.Date).Value = mStart;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (await r.ReadAsync(ct)) { totalDue = r.GetDecimal(0); totalPaid = r.GetDecimal(1); paidCount = r.GetInt64(2); unpaidCount = r.GetInt64(3); }
        }

        await using (var cmd = new NpgsqlCommand("SELECT COALESCE(SUM(amount), 0) FROM operating_expenses WHERE is_trashed = FALSE AND expense_date >= @mStart AND expense_date < @mEnd", conn))
        { cmd.Parameters.Add("mStart", NpgsqlDbType.Date).Value = mStart; cmd.Parameters.Add("mEnd", NpgsqlDbType.Date).Value = mEnd; operatingExp = Convert.ToDecimal(await cmd.ExecuteScalarAsync(ct)); }

        await using (var cmd = new NpgsqlCommand("SELECT COALESCE(SUM(total_amount), 0) FROM advertising_expenses WHERE is_trashed = FALSE AND start_date >= @mStart AND start_date < @mEnd", conn))
        { cmd.Parameters.Add("mStart", NpgsqlDbType.Date).Value = mStart; cmd.Parameters.Add("mEnd", NpgsqlDbType.Date).Value = mEnd; adExp = Convert.ToDecimal(await cmd.ExecuteScalarAsync(ct)); }

        await using (var cmd = new NpgsqlCommand("SELECT COALESCE(SUM(payable_amount), 0) FROM teacher_attendance WHERE is_trashed = FALSE AND status = 'present' AND session_date >= @mStart AND session_date < @mEnd", conn))
        { cmd.Parameters.Add("mStart", NpgsqlDbType.Date).Value = mStart; cmd.Parameters.Add("mEnd", NpgsqlDbType.Date).Value = mEnd; teacherPay = Convert.ToDecimal(await cmd.ExecuteScalarAsync(ct)); }

        var totalArrears = Math.Max(0m, totalDue - totalPaid);
        var totalExpenses = operatingExp + adExp + teacherPay;
        return Results.Ok(new
        {
            month = mStart.ToString("yyyy-MM"), totalDue, totalPaid, totalArrears,
            operatingExpenses = operatingExp, adExpenses = adExp, teacherPayroll = teacherPay,
            totalExpenses, netBalance = totalPaid - totalExpenses, paidCharges = paidCount, unpaidCharges = unpaidCount,
        });
    }

    private static async Task<IResult> TeacherNotesAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/teacher-notes", ct);
        if (!ok) return err!;
        var search = AssistantServiceAuth.Str(body, "search");
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT * FROM (
                SELECT sn.id, 'student' AS target_type, s.id AS target_id, s.full_name AS target_name, sn.note_text, sn.created_at
                FROM student_notes sn JOIN students s ON s.id = sn.student_id
                WHERE sn.is_trashed = FALSE AND (@s IS NULL OR s.full_name ILIKE '%' || @s || '%' ESCAPE '\' OR sn.note_text ILIKE '%' || @s || '%' ESCAPE '\')
                UNION ALL
                SELECT tn.id, 'teacher' AS target_type, t.id AS target_id, t.full_name AS target_name, tn.note_text, tn.created_at
                FROM teacher_notes tn JOIN teachers t ON t.id = tn.teacher_id
                WHERE tn.is_trashed = FALSE AND (@s IS NULL OR t.full_name ILIKE '%' || @s || '%' ESCAPE '\' OR tn.note_text ILIKE '%' || @s || '%' ESCAPE '\')
            ) notes ORDER BY created_at DESC LIMIT 40
            """, conn);
        cmd.Parameters.Add("s", NpgsqlDbType.Text).Value = string.IsNullOrEmpty(search) ? DBNull.Value : AssistantServiceAuth.EscapeLike(search);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new { id = r.GetGuid(0), targetType = r.GetString(1), targetId = r.GetGuid(2), targetName = r.GetString(3), noteText = r.GetString(4), createdAt = r.GetFieldValue<DateTimeOffset>(5).ToString("yyyy-MM-dd HH:mm") });
        return Results.Ok(new { items = list });
    }

    private static async Task<IResult> LiveSessionsAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/live-sessions", ct);
        if (!ok) return err!;
        var cairoNow = CairoTime.Now();
        var rawDate = AssistantServiceAuth.Str(body, "date");
        var targetDate = DateOnly.TryParse(rawDate, out var parsed) ? parsed : DateOnly.FromDateTime(cairoNow.DateTime);
        var dow = (short)targetDate.DayOfWeek;
        var isToday = targetDate == DateOnly.FromDateTime(cairoNow.DateTime);
        var nowMinutes = cairoNow.Hour * 60 + cairoNow.Minute;

        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT s.id, c.id, c.name, t.id, t.full_name, t.phone,
                   to_char(s.starts_at, 'HH24:MI'), EXTRACT(HOUR FROM s.starts_at)::int * 60 + EXTRACT(MINUTE FROM s.starts_at)::int AS start_mins,
                   s.duration_minutes,
                   EXISTS(SELECT 1 FROM teacher_attendance ta WHERE ta.schedule_slot_id = s.id AND ta.session_date = @dt AND ta.is_trashed = FALSE) AS marked,
                   (SELECT lr.status FROM livekit_rooms lr WHERE lr.circle_id = c.id AND (lr.created_at AT TIME ZONE 'Africa/Cairo')::date = @dt ORDER BY lr.created_at DESC LIMIT 1) AS room_status,
                   (SELECT lr.invite_code FROM livekit_rooms lr WHERE lr.circle_id = c.id AND lr.status = 'open' ORDER BY lr.created_at DESC LIMIT 1) AS invite_code
            FROM circle_schedule_slots s
            JOIN circles c ON c.id = s.circle_id AND c.is_active = TRUE AND c.is_trashed = FALSE
            LEFT JOIN teachers t ON t.id = c.teacher_id AND t.is_trashed = FALSE
            WHERE s.is_active = TRUE AND s.is_trashed = FALSE AND s.day_of_week = @dow
            ORDER BY s.starts_at, c.name
            LIMIT 100
            """, conn);
        cmd.Parameters.Add("dow", NpgsqlDbType.Smallint).Value = dow;
        cmd.Parameters.Add("dt", NpgsqlDbType.Date).Value = targetDate;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            var startMins = r.GetInt32(7);
            var duration = r.GetInt32(8);
            var marked = r.GetBoolean(9);
            var roomStatus = r.IsDBNull(10) ? null : r.GetString(10);
            var minutesSinceStart = isToday ? nowMinutes - startMins : 0;
            list.Add(new
            {
                slotId = r.GetGuid(0), circleId = r.GetGuid(1), circleName = r.GetString(2),
                teacherId = r.IsDBNull(3) ? (Guid?)null : r.GetGuid(3),
                teacherName = r.IsDBNull(4) ? null : r.GetString(4),
                teacherPhone = r.IsDBNull(5) ? null : r.GetString(5),
                startsAt = r.GetString(6), durationMinutes = duration, teacherMarked = marked,
                roomStatus, inviteCode = r.IsDBNull(11) ? null : r.GetString(11),
                minutesSinceStart,
                isLate = isToday && minutesSinceStart >= 10 && minutesSinceStart <= duration + 30 && !marked && roomStatus is null,
                isUpcomingSoon = isToday && minutesSinceStart >= -35 && minutesSinceStart <= -5,
                sessionDate = targetDate.ToString("yyyy-MM-dd"),
            });
        }
        return Results.Ok(new { date = targetDate.ToString("yyyy-MM-dd"), cairoTime = cairoNow.ToString("HH:mm"), items = list });
    }

    private static async Task<IResult> UnlinkedUsersAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, _, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/unlinked-users", ct);
        if (!ok) return err!;
        var list = new List<object>();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT u.id, u.username, u.display_name, u.email, u.role_code, u.registration_source,
                   to_char(u.created_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI')
            FROM app_users u
            WHERE u.is_active = TRUE
              AND u.role_code IN ('student', 'guardian')
              AND u.student_id IS NULL
              AND NOT EXISTS (SELECT 1 FROM guardian_students gs WHERE gs.user_id = u.id)
            ORDER BY u.created_at DESC
            LIMIT 50
            """, conn);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new
            {
                id = r.GetGuid(0), username = r.GetString(1), displayName = r.GetString(2),
                email = r.IsDBNull(3) ? null : r.GetString(3),
                roleCode = r.IsDBNull(4) ? "student" : r.GetString(4),
                registrationSource = r.IsDBNull(5) ? "admin" : r.GetString(5),
                createdAt = r.GetString(6),
            });
        return Results.Ok(new { items = list });
    }
}
