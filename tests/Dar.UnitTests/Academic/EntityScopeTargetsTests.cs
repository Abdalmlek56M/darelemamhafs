using Dar.Common.Permissions;
using Dar.Modules.Secretariat.Contracts;
using Dar.Modules.Secretariat.Domain;

namespace Dar.UnitTests.Academic;

/// <summary>Characterizes the owner lookup moved from the legacy scope resolver, and the v1 student reshaping.</summary>
public sealed class EntityScopeTargetsTests
{
    [Theory]
    [InlineData("student", "students")]
    [InlineData("payment", "payments")]
    [InlineData("monthly-charge", "charges")]
    [InlineData("enrollment", "circle-enrollment")]
    [InlineData("circle", "circles")]
    [InlineData("teacher", "teachers")]
    [InlineData("student-attendance", "STUDENT_ATTENDANCE")]
    public void Aliases_resolve_to_the_same_statement(string left, string right)
    {
        Assert.NotNull(EntityScopeTargets.SqlFor(left));
        Assert.Equal(EntityScopeTargets.SqlFor(left), EntityScopeTargets.SqlFor(right));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("users")]
    public void Unknown_types_have_no_statement_so_they_stay_unlinked(string? type) =>
        Assert.Null(EntityScopeTargets.SqlFor(type));

    [Fact]
    public void Every_statement_binds_only_the_record_id()
    {
        foreach (var type in new[] { "student", "teacher-attendance", "payment", "schedule-slot", "teacher-note", "circle", "teacher" })
            Assert.Contains("@id", EntityScopeTargets.SqlFor(type));
    }

    [Fact]
    public void The_versioned_student_keeps_its_twelve_fields_and_drops_the_admin_extras()
    {
        var id = Guid.NewGuid();
        var at = DateTimeOffset.UtcNow;
        var admin = new AdminStudent(id, "S-1", "Name", 9, "1", "g", "2", new DateOnly(2026, 1, 2), "active", "n", at, at,
            "Circle", 10m, 5m, "partial", "f", "m");
        var v1 = StudentResponse.From(admin);
        Assert.Equal((id, "S-1", "Name", 9, "active", "n"), (v1.Id, v1.StudentCode, v1.FullName, v1.AgeYears, v1.Status, v1.Notes));
        Assert.Equal(12, typeof(StudentResponse).GetProperties().Length);
    }
}
