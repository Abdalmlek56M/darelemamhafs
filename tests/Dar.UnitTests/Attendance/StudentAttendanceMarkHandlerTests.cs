using System.Security.Claims;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Features.StudentAttendance;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Dar.UnitTests.Attendance;

/// <summary>Every refusal that comes before the database is touched, with the legacy Arabic message.</summary>
public sealed class StudentAttendanceMarkHandlerTests
{
    private const string Message = "حدد الحصة والطالب وتاريخًا مسجلًا اليوم أو قبله وحالة حضور صحيحة.";
    private static readonly Guid Slot = Guid.NewGuid();
    private static readonly Guid Enrollment = Guid.NewGuid();
    private static readonly DateOnly Yesterday = DateOnly.FromDateTime(DateTime.Today).AddDays(-1);
    private readonly StudentAttendanceMarkHandler _handler = new(null!, null!);
    private readonly ClaimsPrincipal _user = new(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString())], "test"));

    public static IEnumerable<object?[]> Invalid() =>
    [
        [Guid.Empty, Enrollment, Yesterday, "present"],
        [Slot, Guid.Empty, Yesterday, "present"],
        [Slot, Enrollment, default(DateOnly), "present"],
        [Slot, Enrollment, DateOnly.FromDateTime(DateTime.Today).AddDays(1), "present"],
        [Slot, Enrollment, Yesterday, "late"],
        [Slot, Enrollment, Yesterday, "Present"],
        [Slot, Enrollment, Yesterday, ""],
        [Slot, Enrollment, Yesterday, null],
    ];

    [Theory]
    [MemberData(nameof(Invalid))]
    public async Task A_request_that_is_not_complete_is_a_400_on_the_attendance_field(Guid slot, Guid enrollment, DateOnly date, string? status)
    {
        var result = await _handler.MarkAsync(new StudentAttendanceMarkRequest(slot, enrollment, date, status!, null), _user, default);

        var problem = Assert.IsType<ProblemHttpResult>(result);
        Assert.Equal(StatusCodes.Status400BadRequest, problem.StatusCode);
        var details = Assert.IsType<HttpValidationProblemDetails>(problem.ProblemDetails);
        Assert.Equal([Message], details.Errors["attendance"]);
    }
}
