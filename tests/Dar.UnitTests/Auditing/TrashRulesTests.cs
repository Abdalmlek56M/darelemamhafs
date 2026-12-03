using System.Security.Claims;
using Dar.Modules.Auditing.Features.Trash;

namespace Dar.UnitTests.Auditing;

public sealed class TrashRulesTests
{
    private static ClaimsPrincipal Holding(params string[] codes) =>
        new(new ClaimsIdentity(codes.Select(c => new Claim("permission", c)), "test"));

    [Theory]
    [InlineData("student", "students.delete")]
    [InlineData("teacher", "teachers.delete")]
    [InlineData("circle", "circles.delete")]
    [InlineData("student-note", "students.edit")]
    [InlineData("schedule-slot", "schedule.edit")]
    public void A_type_needs_its_own_permission(string type, string code)
    {
        Assert.Equal(code, TrashRules.RequiredPermission(type));
        Assert.True(TrashRules.CanManage(Holding(code), type));
        Assert.False(TrashRules.CanManage(Holding("trash.manage"), type));
    }

    [Theory]
    [InlineData("payment")]
    [InlineData("monthly-charge")]
    [InlineData("PAYMENT")]
    public void Money_types_are_financial_whatever_the_case(string type) => Assert.Contains(type, TrashRules.FinancialTypes);

    [Fact]
    public void A_reader_without_money_rights_only_sees_the_kind_of_a_payment() =>
        Assert.Equal("حركة تحصيل", TrashRules.SafeDisplayName("payment"));

    [Theory]
    [InlineData("""{"full_name":"ZZ"}""", false)]
    [InlineData("""{"full_name":"ZZ","amount":5}""", true)]
    [InlineData("""{"child":[{"amount_due":5}]}""", true)]
    [InlineData(null, false)]
    public void Money_fields_are_found_at_any_depth(string? json, bool expected) => Assert.Equal(expected, TrashRules.HasFinancialFields(json));

    [Fact]
    public void The_display_name_is_the_first_readable_field() =>
        Assert.Equal("ZZ Name", TrashRules.DisplayName("""{"id":"1","full_name":"ZZ Name","student_code":"S1"}""", "students"));
}
