using System.Security.Claims;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Features.StudentAttendance;
using Dar.Modules.Attendance.Features.TeacherAttendance;
using Dar.Modules.Attendance.Persistence;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Dar.IntegrationTests.Payroll;

/// <summary>
/// Double taps, retries and a month locked at the wrong moment. Twenty marks sent at once for the same lesson must leave one row
/// and answer 200 every time (no 500, no duplicate); a duration edit that waits for the row must see a month locked meanwhile.
/// Requires DAR_TEST_DATABASE (a disposable database). The lock uses a month outside PayrollLockBoundaryTests' fixture.
/// </summary>
public sealed class AttendanceSubmitConcurrencyTests
{
    private static readonly Guid ActorId = Guid.Parse("7b000000-0000-4000-8000-00000000c101");
    private static readonly DateOnly Monday = new(2026, 1, 12);
    private const int Parallel = 20;

    private sealed record Ids(Guid Teacher, Guid Circle, Guid Slot, Guid Student, Guid Enrollment);

    [Fact]
    public async Task Twenty_student_marks_at_once_leave_one_row_and_never_fail()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require()!);
        var ids = await SeedAsync(db, Monday);
        var handler = new StudentAttendanceMarkHandler(db, new StudentAttendanceWriteRepository());
        string[] statuses = ["present", "absent", "excused"];

        var results = await Task.WhenAll(Enumerable.Range(0, Parallel).Select(i => Task.Run(() =>
            handler.MarkAsync(new StudentAttendanceMarkRequest(ids.Slot, ids.Enrollment, Monday, statuses[i % 3], null), Principal(), CancellationToken.None))));

        Assert.All(results, r => Assert.Equal(StatusCodes.Status200OK, (r as IStatusCodeHttpResult)?.StatusCode));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM student_attendance WHERE schedule_slot_id=@id AND is_trashed=FALSE", ids.Slot));
    }

    [Fact]
    public async Task Twenty_teacher_marks_at_once_leave_one_row_and_never_fail()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require()!);
        var ids = await SeedAsync(db, Monday);
        var handler = new TeacherAttendanceMarkHandler(db, new TeacherAttendanceWriteRepository());

        var results = await Task.WhenAll(Enumerable.Range(0, Parallel).Select(i => Task.Run(() =>
            handler.MarkAsync(new TeacherAttendanceMarkRequest(ids.Slot, Monday, i % 2 == 0 ? "present" : "absent", null), Principal(), CancellationToken.None))));

        Assert.All(results, r => Assert.Equal(StatusCodes.Status200OK, (r as IStatusCodeHttpResult)?.StatusCode));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM teacher_attendance WHERE schedule_slot_id=@id AND is_trashed=FALSE", ids.Slot));
    }

    [Fact]
    public async Task A_duration_edit_waiting_for_the_row_sees_the_month_locked_in_the_meantime()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require()!);
        var day = new DateOnly(2094, 3, 4);
        var month = new DateOnly(day.Year, day.Month, 1);
        var ids = await SeedAsync(db, day);
        var attendance = await InsertTeacherRowAsync(db, ids, day);
        var handler = new TeacherDurationHandler(db, new TeacherDurationRepository());
        try
        {
            await using var holder = await db.OpenConnectionAsync();
            await using var holding = await holder.BeginTransactionAsync();
            await using (var hold = new NpgsqlCommand("SELECT id FROM teacher_attendance WHERE id=@id FOR UPDATE;", holder, holding))
            {
                hold.Parameters.AddWithValue("id", attendance);
                await hold.ExecuteScalarAsync();
            }

            var edit = Task.Run(() => handler.UpdateAsync(attendance, new TeacherAttendanceDurationRequest(90), Principal(), CancellationToken.None));
            await Task.Delay(400);
            Assert.False(edit.IsCompleted, "the edit must wait for the row lock");
            await ExecuteAsync(db, "INSERT INTO payroll_locks(billing_month,is_locked) VALUES(@d,TRUE)", month);
            await holding.CommitAsync();

            Assert.Equal(StatusCodes.Status409Conflict, ((await edit) as IStatusCodeHttpResult)?.StatusCode);
            Assert.Equal(60L, await ScalarAsync(db, "SELECT duration_minutes FROM teacher_attendance WHERE id=@id", attendance));
        }
        finally { await ExecuteAsync(db, "DELETE FROM payroll_locks WHERE billing_month=@d", month); }
    }

    private static ClaimsPrincipal Principal() => new(new ClaimsIdentity(
        [new Claim(ClaimTypes.NameIdentifier, ActorId.ToString()), new Claim("display_name", "اختبار التزامن"), new Claim("permission", "attendance.edit")], "test"));

    private static async Task<Ids> SeedAsync(NpgsqlDataSource db, DateOnly firstSessionDay)
    {
        var ids = new Ids(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        var tag = ids.Slot.ToString("N")[..8];
        await using var command = db.CreateCommand("""
            INSERT INTO app_users(id, username, display_name, password_hash) VALUES (@actor, 'concurrency_actor', 'اختبار التزامن', 'not-a-real-hash') ON CONFLICT (id) DO NOTHING;
            INSERT INTO teachers(id, teacher_code, full_name, status, hourly_rate) VALUES (@teacher, @tcode, 'معلمة اختبار التزامن', 'active', 60);
            INSERT INTO circles(id, circle_code, name, teacher_id, monthly_fee, is_active, starts_on) VALUES (@circle, @ccode, 'حلقة اختبار التزامن', @teacher, 0, TRUE, DATE '2026-01-01');
            INSERT INTO circle_schedule_slots(id, circle_id, day_of_week, starts_at, duration_minutes, is_active) VALUES (@slot, @circle, @dow, TIME '10:00', 60, TRUE);
            INSERT INTO students(id, student_code, full_name, status, joined_on) VALUES (@student, @scode, 'طالب اختبار التزامن', 'active', DATE '2026-01-01');
            INSERT INTO circle_enrollments(id, student_id, circle_id, starts_on, agreed_monthly_fee, status) VALUES (@enrollment, @student, @circle, DATE '2026-01-01', 0, 'active');
            """);
        command.Parameters.AddWithValue("actor", ActorId);
        command.Parameters.AddWithValue("teacher", ids.Teacher);
        command.Parameters.AddWithValue("tcode", "CC-T-" + tag);
        command.Parameters.AddWithValue("circle", ids.Circle);
        command.Parameters.AddWithValue("ccode", "CC-C-" + tag);
        command.Parameters.AddWithValue("slot", ids.Slot);
        command.Parameters.AddWithValue("dow", (short)firstSessionDay.DayOfWeek);
        command.Parameters.AddWithValue("student", ids.Student);
        command.Parameters.AddWithValue("scode", "CC-S-" + tag);
        command.Parameters.AddWithValue("enrollment", ids.Enrollment);
        await command.ExecuteNonQueryAsync();
        return ids;
    }

    private static async Task<Guid> InsertTeacherRowAsync(NpgsqlDataSource db, Ids ids, DateOnly day)
    {
        var id = Guid.NewGuid();
        await using var command = db.CreateCommand("""
            INSERT INTO teacher_attendance(id, schedule_slot_id, circle_id, teacher_id, session_date, scheduled_start, duration_minutes, status, hourly_rate_snapshot, payable_amount, marked_by)
            VALUES (@id, @slot, @circle, @teacher, @day, TIME '10:00', 60, 'present', 60, 60, @actor);
            """);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("slot", ids.Slot);
        command.Parameters.AddWithValue("circle", ids.Circle);
        command.Parameters.AddWithValue("teacher", ids.Teacher);
        command.Parameters.AddWithValue("day", day);
        command.Parameters.AddWithValue("actor", ActorId);
        await command.ExecuteNonQueryAsync();
        return id;
    }

    private static async Task<long> ScalarAsync(NpgsqlDataSource db, string sql, object parameter)
    {
        await using var command = db.CreateCommand(sql);
        command.Parameters.AddWithValue(sql.Contains("@id") ? "id" : "d", parameter);
        return Convert.ToInt64(await command.ExecuteScalarAsync());
    }

    private static async Task ExecuteAsync(NpgsqlDataSource db, string sql, object parameter)
    {
        await using var command = db.CreateCommand(sql);
        command.Parameters.AddWithValue("d", parameter);
        await command.ExecuteNonQueryAsync();
    }
}
