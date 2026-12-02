using System.Security.Claims;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Features.Payroll;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Dar.UnitTests.Attendance;

/// <summary>The refusals that come before any database work: month format and the reason. Messages are the legacy Arabic text.</summary>
public sealed class PayrollLockHandlerTests
{
    private readonly PayrollLockHandler _handler = new(null!, null!);
    private readonly ClaimsPrincipal _user = new(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString())], "test"));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("2026-13")]
    [InlineData("2026-01-15")]
    [InlineData("jan")]
    public async Task Reading_a_bad_month_is_a_400_on_the_month_field(string? month)
    {
        AssertProblem(await _handler.GetAsync(month, default), "month", "حدد الشهر بصيغة YYYY-MM.");
    }

    [Fact]
    public async Task Locking_a_bad_month_is_refused_before_the_note_is_looked_at()
    {
        AssertProblem(await _handler.LockAsync(new PayrollLockRequest("nope", null), _user, default), "month", "حدد الشهر بصيغة YYYY-MM.");
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Locking_without_a_reason_is_refused(string? note)
    {
        AssertProblem(await _handler.LockAsync(new PayrollLockRequest("2026-01", note), _user, default), "note", "اكتب سبب قفل المسير.");
    }

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public async Task Unlocking_without_a_reason_is_refused_with_its_own_message(string? note)
    {
        AssertProblem(await _handler.UnlockAsync(new PayrollLockRequest("2026-01", note), _user, default), "note", "اكتب سبب فتح المسير.");
    }

    private static void AssertProblem(IResult result, string field, string message)
    {
        var problem = Assert.IsType<ProblemHttpResult>(result);
        Assert.Equal(StatusCodes.Status400BadRequest, problem.StatusCode);
        var details = Assert.IsType<Microsoft.AspNetCore.Http.HttpValidationProblemDetails>(problem.ProblemDetails);
        Assert.Equal([message], details.Errors[field]);
    }
}
