using System.Security.Claims;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Dar.Modules.Academic.Features.Enrollments;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Dar.UnitTests.Academic;

/// <summary>Characterizes the enrollment rules moved from the legacy endpoints (same limits, same refusals, same messages).</summary>
public sealed class EnrollmentRulesTests
{
    private static readonly Guid One = Guid.Parse("00000000-0000-0000-0000-000000000001");
    private static readonly Guid Two = Guid.Parse("00000000-0000-0000-0000-000000000002");

    private static ClaimsPrincipal With(params string[] permissions) =>
        new(new ClaimsIdentity(permissions.Select(p => new Claim("permission", p)), "test"));

    private static BulkEnrollmentWriteRequest Bulk(List<Guid>? ids, List<BulkEnrollmentStudent>? students = null) =>
        new(One, new DateOnly(2026, 2, 1), ids, false, students);

    [Fact]
    public void Bulk_students_drop_empty_ids_and_repeats()
    {
        var students = EnrollmentRules.BulkStudents(Bulk([One, One, Guid.Empty, Two]));
        Assert.Equal([One, Two], students.Select(s => s.StudentId));
        Assert.All(students, s => Assert.Null(s.AgreedMonthlyFee));
    }

    [Fact]
    public void Bulk_explicit_list_wins_and_keeps_the_first_fee_of_a_repeat()
    {
        var students = EnrollmentRules.BulkStudents(Bulk([Two], [new(One, 50m), new(One, 99m), new(Guid.Empty, 1m)]));
        var only = Assert.Single(students);
        Assert.Equal((One, 50m), (only.StudentId, only.AgreedMonthlyFee));
    }

    [Fact]
    public void Bulk_students_stop_at_two_hundred() =>
        Assert.Equal(200, EnrollmentRules.BulkStudents(Bulk(Enumerable.Range(1, 205).Select(i => new Guid(i, 0, 0, new byte[8])).ToList())).Length);

    [Theory]
    [InlineData("2025-12-31", false, true)]
    [InlineData("2026-01-01", false, false)]
    [InlineData("2026-03-01", true, false)]
    [InlineData("2026-03-02", true, true)]
    public void A_date_must_lie_inside_the_enrollment_period(string date, bool hasEnd, bool outside) =>
        Assert.Equal(outside, EnrollmentRules.OutsidePeriod(new DateOnly(2026, 1, 1), hasEnd ? new DateOnly(2026, 3, 1) : null, DateOnly.Parse(date)));

    [Fact]
    public void A_reason_may_have_five_hundred_characters()
    {
        Assert.False(EnrollmentRules.ReasonTooLong(new string('r', 500)));
        Assert.False(EnrollmentRules.ReasonTooLong(null));
        Assert.True(EnrollmentRules.ReasonTooLong(new string('r', 501)));
    }

    [Fact]
    public void Without_money_rights_a_sent_fee_is_forbidden_and_none_means_the_circle_fee()
    {
        Assert.IsType<ForbidHttpResult>(EnrollmentFeeGate.ForCreate(With("students.edit"), 10m).Refusal);
        Assert.Equal((null, null), EnrollmentFeeGate.ForCreate(With("students.edit"), null));
    }

    [Fact]
    public void With_money_rights_the_fee_is_required_and_rounded()
    {
        var finance = With("finance.read", "finance.edit");
        Assert.IsAssignableFrom<IStatusCodeHttpResult>(EnrollmentFeeGate.ForCreate(finance, null).Refusal);
        Assert.Equal(250.13m, EnrollmentFeeGate.ForCreate(finance, 250.125m).Fee);
        Assert.Equal(400, ((IStatusCodeHttpResult)EnrollmentFeeGate.ForCreate(finance, -1m).Refusal!).StatusCode);
        Assert.Equal(400, ((IStatusCodeHttpResult)EnrollmentFeeGate.ForCreate(finance, 99999999999m).Refusal!).StatusCode);
    }

    [Fact]
    public void Editing_money_needs_both_finance_rights()
    {
        Assert.IsType<ForbidHttpResult>(EnrollmentFeeGate.ForCreate(With("finance.edit"), 10m).Refusal);
        Assert.IsType<ForbidHttpResult>(EnrollmentFeeGate.ForCreate(With("finance.read"), 10m).Refusal);
    }

    [Fact]
    public void Bulk_fees_follow_the_same_rights_and_may_be_partial()
    {
        var students = new BulkEnrollmentStudent[] { new(One, null), new(Two, 91.239m) };
        var (refusal, fees) = EnrollmentFeeGate.ForBulk(With("finance.read", "finance.edit"), students);
        Assert.Null(refusal);
        Assert.Equal([null, 91.24m], fees);
        Assert.IsType<ForbidHttpResult>(EnrollmentFeeGate.ForBulk(With("students.edit"), students).Refusal);
        Assert.Equal(400, ((IStatusCodeHttpResult)EnrollmentFeeGate.ForBulk(With("finance.read", "finance.edit"), [new(One, -5m)]).Refusal!).StatusCode);
    }
}
