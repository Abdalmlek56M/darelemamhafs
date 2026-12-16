using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Persistence;
using Dar.Modules.Finance.Persistence;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Assistant;

/// <summary>ADR-0011: what the asking user may see right now, computed here with that user's own permissions and scope
/// (the same repositories as the normal pages), never by the assistant. A teacher gets only their circles; a supervisor
/// gets only their scoped circles/requests; a student/guardian gets only their explicitly linked students.</summary>
public static class AssistantContext
{
    private const int MaxItems = 30;

    public static async Task<object> BuildAsync(ClaimsPrincipal user, string tier, NpgsqlDataSource db,
        StudentAttendanceReadRepository attendance, CollectionsRepository collections, CancellationToken ct)
    {
        var cairoToday = CairoTime.Today();
        var label = cairoToday.ToString("yyyy-MM");
        if (!BillingMonth.TryParse(label, out var month)) return new { month = (string?)null };

        if (tier == "member")
            return await BuildMemberContextAsync(user, db, cairoToday, label, ct);

        object? absences = null, arrears = null, todaySchedule = null, pendingRequests = null;
        if (user.HasClaim("permission", "attendance.read") || user.HasClaim("permission", "attendance.edit"))
        {
            var (rows, _) = await attendance.ListAsync(month, user, new PageRequest(1, 100), false, ct);
            absences = rows.Where(r => r.Status == "absent").GroupBy(r => r.StudentName)
                .Select(g => new { student = g.Key, circle = g.First().CircleName, count = g.Count() })
                .OrderByDescending(x => x.count).Take(MaxItems).ToList();
        }
        if (user.HasClaim("permission", "finance.read"))
        {
            var (rows, _) = await collections.LoadAsync(user, month, null, ct);
            arrears = rows.Where(r => r.Balance > 0)
                .Select(r => new { student = r.StudentName, circle = r.CircleName, balance = r.Balance }).Take(MaxItems).ToList();
        }

        if (tier is "teacher" or "supervisor")
        {
            await using var conn = await db.OpenConnectionAsync(ct);
            var scope = await ScopeLoader.LoadAsync(conn, user, ct);
            var dow = (short)cairoToday.DayOfWeek;
            var allowAll = tier == "supervisor" && scope.All;
            var circleIds = (tier == "supervisor" && !scope.All) ? scope.CircleIds.ToArray() : null;
            var scopeTeacherIds = (tier == "supervisor" && !scope.All) ? scope.TeacherIds.ToArray() : null;
            var teacherId = Guid.TryParse(user.FindFirstValue("teacher_id"), out var tid) ? tid : (Guid?)null;

            if (allowAll || (circleIds is { Length: > 0 }) || (scopeTeacherIds is { Length: > 0 }) || teacherId.HasValue)
            {
                var sched = new List<object>();
                await using (var cmd = new NpgsqlCommand("""
                    SELECT c.id, c.name, t.full_name, to_char(s.starts_at, 'HH24:MI'), s.duration_minutes
                    FROM circle_schedule_slots s
                    JOIN circles c ON c.id = s.circle_id AND c.is_active = TRUE AND c.is_trashed = FALSE
                    LEFT JOIN teachers t ON t.id = c.teacher_id
                    WHERE s.is_active = TRUE AND s.is_trashed = FALSE AND s.day_of_week = @dow
                      AND (@all = TRUE
                           OR (@cids IS NOT NULL AND c.id = ANY(@cids))
                           OR (@stids IS NOT NULL AND c.teacher_id = ANY(@stids))
                           OR (@tid IS NOT NULL AND c.teacher_id = @tid))
                    ORDER BY s.starts_at
                    LIMIT 25
                    """, conn))
                {
                    cmd.Parameters.Add("dow", NpgsqlDbType.Smallint).Value = dow;
                    cmd.Parameters.Add("all", NpgsqlDbType.Boolean).Value = allowAll;
                    cmd.Parameters.Add("cids", NpgsqlDbType.Array | NpgsqlDbType.Uuid).Value = (object?)circleIds ?? DBNull.Value;
                    cmd.Parameters.Add("stids", NpgsqlDbType.Array | NpgsqlDbType.Uuid).Value = (object?)scopeTeacherIds ?? DBNull.Value;
                    cmd.Parameters.Add("tid", NpgsqlDbType.Uuid).Value = teacherId.HasValue ? teacherId.Value : DBNull.Value;
                    await using var r = await cmd.ExecuteReaderAsync(ct);
                    while (await r.ReadAsync(ct))
                        sched.Add(new { circleId = r.GetGuid(0), circle = r.GetString(1), teacher = r.IsDBNull(2) ? null : r.GetString(2), startsAt = r.GetString(3), duration = r.GetInt32(4) });
                }
                if (sched.Count > 0) todaySchedule = sched;

                if (tier == "supervisor")
                {
                    var reqs = new List<object>();
                    await using var rcmd = new NpgsqlCommand("""
                        SELECT ar.id, ar.request_type, t.full_name, c.name, to_char(ar.request_date, 'YYYY-MM-DD'), ar.reason
                        FROM attendance_requests ar
                        JOIN teachers t ON t.id = ar.teacher_id
                        JOIN circles c ON c.id = ar.circle_id
                        WHERE ar.status = 'pending' AND ar.is_trashed = FALSE
                          AND (@all = TRUE OR (@cids IS NOT NULL AND ar.circle_id = ANY(@cids)) OR (@stids IS NOT NULL AND ar.teacher_id = ANY(@stids)))
                        ORDER BY ar.created_at DESC
                        LIMIT 15
                        """, conn);
                    rcmd.Parameters.Add("all", NpgsqlDbType.Boolean).Value = scope.All;
                    rcmd.Parameters.Add("cids", NpgsqlDbType.Array | NpgsqlDbType.Uuid).Value = (object?)circleIds ?? DBNull.Value;
                    rcmd.Parameters.Add("stids", NpgsqlDbType.Array | NpgsqlDbType.Uuid).Value = (object?)scopeTeacherIds ?? DBNull.Value;
                    await using var rr = await rcmd.ExecuteReaderAsync(ct);
                    while (await rr.ReadAsync(ct))
                        reqs.Add(new { id = rr.GetGuid(0), type = rr.GetString(1), teacher = rr.GetString(2), circle = rr.GetString(3), date = rr.IsDBNull(4) ? null : rr.GetString(4), reason = rr.GetString(5) });
                    if (reqs.Count > 0) pendingRequests = reqs;
                }
            }
        }

        return new { month = label, today = cairoToday.ToString("yyyy-MM-dd"), absences, arrears, todaySchedule, pendingRequests };
    }

    private static async Task<object> BuildMemberContextAsync(ClaimsPrincipal user, NpgsqlDataSource db, DateOnly cairoToday, string label, CancellationToken ct)
    {
        if (!Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            return new { month = label };
        var mStart = new DateOnly(cairoToday.Year, cairoToday.Month, 1);
        var mEnd = mStart.AddMonths(1);

        await using var conn = await db.OpenConnectionAsync(ct);
        var studentIds = new List<Guid>();
        await using (var cmd = new NpgsqlCommand("""
            SELECT student_id FROM app_users WHERE id = @uid AND student_id IS NOT NULL
            UNION
            SELECT student_id FROM guardian_students WHERE user_id = @uid
            LIMIT 10
            """, conn))
        {
            cmd.Parameters.Add("uid", NpgsqlDbType.Uuid).Value = userId;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct)) studentIds.Add(r.GetGuid(0));
        }
        if (studentIds.Count == 0)
            return new { month = label, linked = false };

        var students = new List<object>();
        foreach (var sid in studentIds)
        {
            string? name = null;
            await using (var sc = new NpgsqlCommand("SELECT full_name FROM students WHERE id=@id AND is_trashed = FALSE AND status <> 'archived'", conn))
            {
                sc.Parameters.Add("id", NpgsqlDbType.Uuid).Value = sid;
                name = await sc.ExecuteScalarAsync(ct) as string;
            }
            if (name is null) continue;

            var circles = new List<string>();
            await using (var cc = new NpgsqlCommand("SELECT c.name FROM circle_enrollments ce JOIN circles c ON c.id = ce.circle_id AND c.is_trashed = FALSE WHERE ce.student_id=@id AND ce.is_trashed = FALSE AND ce.status='active'", conn))
            {
                cc.Parameters.Add("id", NpgsqlDbType.Uuid).Value = sid;
                await using var cr = await cc.ExecuteReaderAsync(ct);
                while (await cr.ReadAsync(ct)) circles.Add(cr.GetString(0));
            }

            long present = 0, absent = 0;
            await using (var ac = new NpgsqlCommand("""
                SELECT COUNT(*) FILTER (WHERE sa.status='present'), COUNT(*) FILTER (WHERE sa.status='absent')
                FROM student_attendance sa
                JOIN circle_enrollments ce ON ce.id = sa.enrollment_id
                WHERE ce.student_id=@id AND sa.is_trashed=FALSE AND sa.session_date >= @s AND sa.session_date < @e
                """, conn))
            {
                ac.Parameters.Add("id", NpgsqlDbType.Uuid).Value = sid;
                ac.Parameters.Add("s", NpgsqlDbType.Date).Value = mStart;
                ac.Parameters.Add("e", NpgsqlDbType.Date).Value = mEnd;
                await using var ar = await ac.ExecuteReaderAsync(ct);
                if (await ar.ReadAsync(ct)) { present = ar.GetInt64(0); absent = ar.GetInt64(1); }
            }

            decimal balance = 0m;
            await using (var fc = new NpgsqlCommand("""
                SELECT GREATEST(0, COALESCE(SUM(mc.amount_due), 0) - COALESCE((
                    SELECT SUM(p.amount) FROM payments p
                    JOIN monthly_charges mc2 ON mc2.id = p.monthly_charge_id
                    JOIN circle_enrollments ce2 ON ce2.id = mc2.enrollment_id
                    WHERE ce2.student_id=@id AND mc2.billing_month=@s AND mc2.voided_at IS NULL AND mc2.is_trashed=FALSE AND p.voided_at IS NULL AND p.is_trashed=FALSE
                ), 0))
                FROM monthly_charges mc
                JOIN circle_enrollments ce ON ce.id = mc.enrollment_id
                WHERE ce.student_id=@id AND mc.billing_month=@s AND mc.voided_at IS NULL AND mc.is_trashed=FALSE
                """, conn))
            {
                fc.Parameters.Add("id", NpgsqlDbType.Uuid).Value = sid;
                fc.Parameters.Add("s", NpgsqlDbType.Date).Value = mStart;
                balance = Convert.ToDecimal(await fc.ExecuteScalarAsync(ct));
            }

            students.Add(new { student = name, circles, presentThisMonth = present, absentThisMonth = absent, balanceThisMonth = balance });
        }

        return new { month = label, linked = true, myStudents = students };
    }
}
