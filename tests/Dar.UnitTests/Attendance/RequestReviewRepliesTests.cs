using Dar.Common.Requests;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Dar.UnitTests.Attendance;

/// <summary>One table of refusals shared by the admin review route and the supervisor review route: status codes pinned.</summary>
public sealed class RequestReviewRepliesTests
{
    [Theory]
    [InlineData(RequestReviewOutcome.NotFound, 404)]
    [InlineData(RequestReviewOutcome.Forbidden, 403)]
    [InlineData(RequestReviewOutcome.AlreadyReviewed, 409)]
    [InlineData(RequestReviewOutcome.MissingSchedule, 400)]
    [InlineData(RequestReviewOutcome.MissingAttendance, 400)]
    [InlineData(RequestReviewOutcome.InvalidDuration, 400)]
    [InlineData(RequestReviewOutcome.InvalidStatus, 400)]
    [InlineData(RequestReviewOutcome.InvalidAmount, 400)]
    [InlineData(RequestReviewOutcome.Locked, 409)]
    [InlineData(RequestReviewOutcome.CompletedSessionExists, 409)]
    public void Every_refusal_keeps_its_legacy_status_code(RequestReviewOutcome outcome, int expected)
    {
        var result = RequestReviewReplies.Refusal(outcome, RequestReviewReplies.AdminLockedMessage);
        Assert.Equal(expected, (result as IStatusCodeHttpResult)?.StatusCode);
    }

    [Fact]
    public void The_locked_text_is_the_one_the_caller_passes()
    {
        var admin = (RequestReviewReplies.Refusal(RequestReviewOutcome.Locked, RequestReviewReplies.AdminLockedMessage) as IValueHttpResult)?.Value?.ToString();
        var supervisor = (RequestReviewReplies.Refusal(RequestReviewOutcome.Locked, RequestReviewReplies.SupervisorLockedMessage) as IValueHttpResult)?.Value?.ToString();
        Assert.Contains("اعتماد الطلب", admin);
        Assert.Contains("تعديل الحضور أو الأجر", supervisor);
    }

    [Fact]
    public void The_validation_refusals_name_the_legacy_fields()
    {
        string[] fields = ["request", "durationMinutes", "status", "amount"];
        RequestReviewOutcome[] outcomes = [RequestReviewOutcome.MissingSchedule, RequestReviewOutcome.InvalidDuration, RequestReviewOutcome.InvalidStatus, RequestReviewOutcome.InvalidAmount];
        for (var i = 0; i < fields.Length; i++)
        {
            var problem = Assert.IsType<ProblemHttpResult>(RequestReviewReplies.Refusal(outcomes[i], "x"));
            var details = Assert.IsType<HttpValidationProblemDetails>(problem.ProblemDetails);
            Assert.True(details.Errors.ContainsKey(fields[i]), fields[i]);
        }
    }
}
