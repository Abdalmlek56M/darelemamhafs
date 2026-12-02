using System.Security.Claims;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Domain;
using Dar.Modules.Attendance.Features.TeacherAttendance;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Dar.UnitTests.Attendance;

/// <summary>The pure rules of marking a teacher (note, pay, well-formed request) and the refusals that come before the database.</summary>
public sealed class TeacherAttendanceRulesTests
{
    private static readonly Guid Slot = Guid.NewGuid();
    private static readonly Guid Teacher = Guid.NewGuid();
    private static readonly DateOnly Day = new(2026, 1, 12);

    [Theory]
    [InlineData("present", true)]
    [InlineData("absent", true)]
    [InlineData("cancelled", true)]
    [InlineData("excused", false)]
    [InlineData("Present", false)]
    [InlineData("", false)]
    public void Only_present_absent_and_cancelled_are_statuses(string status, bool expected)
    {
        Assert.Equal(expected, TeacherAttendanceRules.IsWellFormed(new TeacherAttendanceMarkRequest(Slot, Day, status, null)));
    }

    [Fact]
    public void An_empty_slot_or_a_default_date_is_not_well_formed()
    {
        Assert.False(TeacherAttendanceRules.IsWellFormed(new TeacherAttendanceMarkRequest(Guid.Empty, Day, "present", null)));
        Assert.False(TeacherAttendanceRules.IsWellFormed(new TeacherAttendanceMarkRequest(Slot, default, "present", null)));
    }

    [Theory]
    [InlineData(false, "ZZ", "  typed  ", "typed")]
    [InlineData(false, "ZZ", null, null)]
    [InlineData(true, "سارة", null, "بديلة عن سارة")]
    [InlineData(true, "سارة", "   ", "بديلة عن سارة")]
    [InlineData(true, "سارة", " مرضت ", "بديلة عن سارة · مرضت")]
    public void The_note_of_a_substitute_names_the_assigned_teacher(bool substitute, string assigned, string? typed, string? expected)
    {
        Assert.Equal(expected, TeacherAttendanceRules.NoteFor(substitute, assigned, typed));
    }

    [Fact]
    public void A_present_mark_is_paid_by_the_slot_minutes_at_the_teacher_rate()
    {
        Assert.True(TeacherAttendanceRules.TryPay("present", 50m, 60, Teacher, null, out var payable, out var conflict));
        Assert.Equal(50m, payable);
        Assert.Equal(0m, conflict);
    }

    [Fact]
    public void An_absent_mark_is_not_paid()
    {
        Assert.True(TeacherAttendanceRules.TryPay("absent", 50m, 60, Teacher, null, out var payable, out _));
        Assert.Equal(0m, payable);
    }

    [Fact]
    public void The_same_teacher_keeps_the_rate_and_the_corrected_minutes_of_the_existing_row()
    {
        var existing = new ExistingAttendance(Teacher, 40m, 45);
        Assert.True(TeacherAttendanceRules.TryPay("present", 80m, 60, Teacher, existing, out var payable, out var conflict));
        Assert.Equal(40m, payable);
        Assert.Equal(30m, conflict);
    }

    [Fact]
    public void A_substitute_replacing_a_row_is_paid_for_the_minutes_that_row_had_at_her_own_rate()
    {
        var existing = new ExistingAttendance(Guid.NewGuid(), 40m, 30);
        Assert.True(TeacherAttendanceRules.TryPay("present", 80m, 60, Teacher, existing, out var payable, out var conflict));
        Assert.Equal(80m, payable);
        Assert.Equal(40m, conflict);
    }

    [Fact]
    public void A_rate_that_overflows_the_money_limit_is_refused()
    {
        Assert.False(TeacherAttendanceRules.TryPay("present", 99999999999m, 60, Teacher, null, out _, out _));
    }

    [Fact]
    public async Task A_duration_outside_15_to_360_is_a_400_before_the_database_is_used()
    {
        var handler = new TeacherDurationHandler(null!, null!);
        var user = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString())], "test"));
        foreach (var minutes in new[] { 14, 361, 0, -5 })
        {
            var problem = Assert.IsType<ProblemHttpResult>(await handler.UpdateAsync(Guid.NewGuid(), new TeacherAttendanceDurationRequest(minutes), user, default));
            Assert.Equal(StatusCodes.Status400BadRequest, problem.StatusCode);
            var details = Assert.IsType<HttpValidationProblemDetails>(problem.ProblemDetails);
            Assert.Equal(["مدة الحصة يجب أن تكون من 15 إلى 360 دقيقة."], details.Errors["durationMinutes"]);
        }
    }

    [Fact]
    public async Task A_mark_with_a_bad_status_is_a_400_before_the_database_is_used()
    {
        var handler = new TeacherAttendanceMarkHandler(null!, null!);
        var user = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString())], "test"));
        var problem = Assert.IsType<ProblemHttpResult>(await handler.MarkAsync(new TeacherAttendanceMarkRequest(Slot, Day, "late", null), user, default));
        Assert.Equal(StatusCodes.Status400BadRequest, problem.StatusCode);
        var details = Assert.IsType<HttpValidationProblemDetails>(problem.ProblemDetails);
        Assert.Equal(["حدد الحصة وتاريخها والحالة الصحيحة للحضور."], details.Errors["attendance"]);
    }
}
