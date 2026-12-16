using System.Security.Claims;
using System.Text.RegularExpressions;
using Dar.Common.Domain;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Portal;

public sealed record PortalCircleDto(Guid CircleId, string CircleName, string? TeacherName, string? ScheduleText);
public sealed record PortalSlotDto(int DayOfWeek, string StartsAt, int DurationMinutes, string CircleName, string? TeacherName);
public sealed record PortalAttendanceRowDto(string Date, string Status, string CircleName, string? Note);
public sealed record PortalAttendanceSummaryDto(string Month, int Present, int Absent, int Excused, IReadOnlyList<PortalAttendanceRowDto> Recent);
public sealed record PortalPaymentDto(decimal Amount, DateTimeOffset PaidAt, string? Method, string? Reference);
public sealed record PortalFinanceDto(string Month, decimal Due, decimal Paid, decimal Balance, IReadOnlyList<PortalPaymentDto> Payments);
public sealed record PortalStudentDto(
    Guid Id,
    string FullName,
    string Status,
    IReadOnlyList<PortalCircleDto> Circles,
    IReadOnlyList<PortalSlotDto> Schedule,
    PortalAttendanceSummaryDto Attendance,
    PortalFinanceDto Finance);
public sealed record PortalOverviewResponse(bool IsGuardian, string Month, IReadOnlyList<PortalStudentDto> Students);

/// <summary>Server-scoped student and guardian portal (R2 &amp; R3).
/// Every record is strictly scoped to the authenticated account's linked student_id or guardian_phone.</summary>
public static class PortalEndpoints
{
    public static IEndpointRouteBuilder MapPortalEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/v1/portal/overview", GetOverviewAsync)
            .RequireAuthorization()
            .WithTags("portal");
        return app;
    }

    private static async Task<IResult> GetOverviewAsync(HttpContext http, NpgsqlDataSource db, CancellationToken ct)
    {
        var rawId = http.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(rawId, out var userId))
            return Results.Unauthorized();

        var isGuardian = http.User.HasClaim("permission", "guardian.portal");
        var cairoToday = CairoTime.Today();
        var monthDate = new DateOnly(cairoToday.Year, cairoToday.Month, 1);
        var monthLabel = monthDate.ToString("yyyy-MM");

        await using var conn = await db.OpenConnectionAsync(ct);

        Guid? linkedStudentId = null;
        string? guardianPhone = null;
        await using (var cmd = new NpgsqlCommand("SELECT student_id, guardian_phone FROM app_users WHERE id = @id", conn))
        {
            cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = userId;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return Results.Unauthorized();
            linkedStudentId = r.IsDBNull(0) ? null : r.GetGuid(0);
            guardianPhone = r.IsDBNull(1) ? null : r.GetString(1)?.Trim();
        }

        var studentBasics = new List<(Guid Id, string Name, string Status)>();
        var digitsOnly = string.IsNullOrWhiteSpace(guardianPhone) ? "" : Regex.Replace(guardianPhone, "[^0-9]", "");
        // 1. Explicit student link (for student accounts) and explicit guardian_students join rows (assigned by Admin).
        var seenIds = new HashSet<Guid>();
        if (linkedStudentId is Guid sid)
        {
            await using var cmd = new NpgsqlCommand("SELECT id, full_name, status FROM students WHERE id = @sid AND is_trashed = FALSE AND status <> 'archived'", conn);
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = sid;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
                if (seenIds.Add(r.GetGuid(0))) studentBasics.Add((r.GetGuid(0), r.GetString(1), r.GetString(2)));
        }

        await using (var cmd = new NpgsqlCommand("""
            SELECT s.id, s.full_name, s.status
            FROM guardian_students gs
            JOIN students s ON s.id = gs.student_id
            WHERE gs.user_id = @uid AND s.is_trashed = FALSE AND s.status <> 'archived'
            ORDER BY s.full_name
            """, conn))
        {
            cmd.Parameters.Add("uid", NpgsqlDbType.Uuid).Value = userId;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                isGuardian = true;
                if (seenIds.Add(r.GetGuid(0))) studentBasics.Add((r.GetGuid(0), r.GetString(1), r.GetString(2)));
            }
        }

        // 2. Legacy guardian_phone fallback only when no explicit link exists and phone has >= 7 digits.
        if (studentBasics.Count == 0 && digitsOnly.Length >= 7)
        {
            isGuardian = true;
            await using var cmd = new NpgsqlCommand("""
                SELECT id, full_name, status
                FROM students
                WHERE COALESCE(guardian_phone, '') <> ''
                  AND length(regexp_replace(guardian_phone, '[^0-9]', '', 'g')) >= 7
                  AND regexp_replace(guardian_phone, '[^0-9]', '', 'g') = @digits
                  AND is_trashed = FALSE
                  AND status <> 'archived'
                ORDER BY full_name
                """, conn);
            cmd.Parameters.Add("digits", NpgsqlDbType.Text).Value = digitsOnly;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
                if (seenIds.Add(r.GetGuid(0))) studentBasics.Add((r.GetGuid(0), r.GetString(1), r.GetString(2)));
        }

        var students = new List<PortalStudentDto>(studentBasics.Count);
        foreach (var (id, name, status) in studentBasics)
        {
            var circles = await LoadCirclesAsync(conn, id, ct);
            var schedule = await LoadScheduleAsync(conn, id, ct);
            var attendance = await LoadAttendanceAsync(conn, id, monthDate, monthLabel, ct);
            var finance = await LoadFinanceAsync(conn, id, monthDate, monthLabel, ct);
            students.Add(new PortalStudentDto(id, name, status, circles, schedule, attendance, finance));
        }

        return Results.Ok(new PortalOverviewResponse(isGuardian, monthLabel, students));
    }

    private static async Task<List<PortalCircleDto>> LoadCirclesAsync(NpgsqlConnection conn, Guid studentId, CancellationToken ct)
    {
        var list = new List<PortalCircleDto>();
        await using var cmd = new NpgsqlCommand("""
            SELECT c.id, c.name, t.full_name, c.schedule_text
            FROM circle_enrollments ce
            JOIN circles c ON c.id = ce.circle_id
            LEFT JOIN teachers t ON t.id = c.teacher_id
            WHERE ce.student_id = @sid AND ce.is_trashed = FALSE AND ce.status = 'active' AND c.is_trashed = FALSE AND c.is_active = TRUE
            ORDER BY c.name
            """, conn);
        cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new PortalCircleDto(r.GetGuid(0), r.GetString(1), r.IsDBNull(2) ? null : r.GetString(2), r.IsDBNull(3) ? null : r.GetString(3)));
        return list;
    }

    private static async Task<List<PortalSlotDto>> LoadScheduleAsync(NpgsqlConnection conn, Guid studentId, CancellationToken ct)
    {
        var list = new List<PortalSlotDto>();
        await using var cmd = new NpgsqlCommand("""
            SELECT s.day_of_week, to_char(s.starts_at, 'HH24:MI'), s.duration_minutes, c.name, t.full_name
            FROM circle_enrollments ce
            JOIN circles c ON c.id = ce.circle_id
            JOIN circle_schedule_slots s ON s.circle_id = c.id AND s.is_trashed = FALSE AND s.is_active = TRUE
            LEFT JOIN teachers t ON t.id = c.teacher_id
            WHERE ce.student_id = @sid AND ce.is_trashed = FALSE AND ce.status = 'active' AND c.is_trashed = FALSE AND c.is_active = TRUE
            ORDER BY s.day_of_week, s.starts_at
            """, conn);
        cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            list.Add(new PortalSlotDto(r.GetInt16(0), r.GetString(1), r.GetInt32(2), r.GetString(3), r.IsDBNull(4) ? null : r.GetString(4)));
        return list;
    }

    private static async Task<PortalAttendanceSummaryDto> LoadAttendanceAsync(NpgsqlConnection conn, Guid studentId, DateOnly monthDate, string monthLabel, CancellationToken ct)
    {
        int present = 0, absent = 0, excused = 0;
        var recent = new List<PortalAttendanceRowDto>();
        var nextMonth = monthDate.AddMonths(1);

        await using (var cmd = new NpgsqlCommand("""
            SELECT sa.status, COUNT(*)
            FROM student_attendance sa
            JOIN circle_enrollments ce ON ce.id = sa.enrollment_id
            WHERE ce.student_id = @sid AND sa.is_trashed = FALSE
              AND sa.session_date >= @mStart AND sa.session_date < @mEnd
            GROUP BY sa.status
            """, conn))
        {
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            cmd.Parameters.Add("mStart", NpgsqlDbType.Date).Value = monthDate;
            cmd.Parameters.Add("mEnd", NpgsqlDbType.Date).Value = nextMonth;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                var st = r.GetString(0);
                var cnt = (int)r.GetInt64(1);
                if (st == "present") present = cnt;
                else if (st == "absent") absent = cnt;
                else if (st == "excused") excused = cnt;
            }
        }

        await using (var cmd = new NpgsqlCommand("""
            SELECT to_char(sa.session_date, 'YYYY-MM-DD'), sa.status, c.name, sa.note
            FROM student_attendance sa
            JOIN circle_enrollments ce ON ce.id = sa.enrollment_id
            JOIN circles c ON c.id = ce.circle_id
            WHERE ce.student_id = @sid AND sa.is_trashed = FALSE
            ORDER BY sa.session_date DESC
            LIMIT 10
            """, conn))
        {
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
                recent.Add(new PortalAttendanceRowDto(r.GetString(0), r.GetString(1), r.GetString(2), r.IsDBNull(3) ? null : r.GetString(3)));
        }

        return new PortalAttendanceSummaryDto(monthLabel, present, absent, excused, recent);
    }

    private static async Task<PortalFinanceDto> LoadFinanceAsync(NpgsqlConnection conn, Guid studentId, DateOnly monthDate, string monthLabel, CancellationToken ct)
    {
        decimal due = 0m, paid = 0m;
        await using (var cmd = new NpgsqlCommand("""
            SELECT COALESCE(SUM(mc.amount_due), 0),
                   COALESCE((SELECT SUM(p.amount) FROM payments p
                             WHERE p.monthly_charge_id = ANY(ARRAY_AGG(mc.id))
                               AND p.voided_at IS NULL AND p.is_trashed = FALSE), 0)
            FROM monthly_charges mc
            JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
            WHERE ce.student_id = @sid AND mc.billing_month = @mStart
              AND mc.voided_at IS NULL AND mc.is_trashed = FALSE
            """, conn))
        {
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            cmd.Parameters.Add("mStart", NpgsqlDbType.Date).Value = monthDate;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (await r.ReadAsync(ct))
            {
                due = r.GetDecimal(0);
                paid = r.GetDecimal(1);
            }
        }

        var payments = new List<PortalPaymentDto>();
        await using (var cmd = new NpgsqlCommand("""
            SELECT p.amount, p.paid_at, p.method, p.reference
            FROM payments p
            JOIN monthly_charges mc ON mc.id = p.monthly_charge_id
            JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
            WHERE ce.student_id = @sid
              AND p.voided_at IS NULL AND p.is_trashed = FALSE
              AND mc.voided_at IS NULL AND mc.is_trashed = FALSE
            ORDER BY p.paid_at DESC
            LIMIT 6
            """, conn))
        {
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
                payments.Add(new PortalPaymentDto(r.GetDecimal(0), r.GetFieldValue<DateTimeOffset>(1), r.IsDBNull(2) ? null : r.GetString(2), r.IsDBNull(3) ? null : r.GetString(3)));
        }

        var balance = Math.Max(0m, due - paid);
        return new PortalFinanceDto(monthLabel, due, paid, balance, payments);
    }
}
