using Dar.Common.Audit;

namespace Dar.UnitTests.Auditing;

/// <summary>Characterizes which row a write request is taken to change (moved unchanged from the legacy audit middleware).</summary>
public sealed class AuditTargetTests
{
    private static readonly Guid Id = Guid.Parse("11111111-1111-4111-8111-111111111111");
    private static readonly Guid Child = Guid.Parse("22222222-2222-4222-8222-222222222222");

    [Theory]
    [InlineData("/api/students", "students")]
    [InlineData("/api/teachers", "teachers")]
    [InlineData("/api/circles", "circles")]
    [InlineData("/api/enrollments", "circle_enrollments")]
    [InlineData("/api/schedule-slots", "circle_schedule_slots")]
    [InlineData("/api/teacher-attendance", "teacher_attendance")]
    [InlineData("/api/advertising-expenses", "advertising_expenses")]
    [InlineData("/api/operating-expenses", "operating_expenses")]
    [InlineData("/api/charges", "monthly_charges")]
    [InlineData("/api/payments", "payments")]
    [InlineData("/api/collection-reports", "collection_reports")]
    [InlineData("/api/admin/users", "app_users")]
    public void A_collection_route_names_the_table_without_an_id(string path, string table) =>
        Assert.Equal(new AuditTarget(table, null), AuditTarget.Resolve(path, null));

    [Fact]
    public void The_last_guid_of_the_route_is_the_id() =>
        Assert.Equal(new AuditTarget("circles", Id), AuditTarget.Resolve($"/api/circles/{Id}/with-schedule", null));

    [Fact]
    public void A_nested_route_takes_the_last_guid() =>
        Assert.Equal(new AuditTarget("payments", Child), AuditTarget.Resolve($"/api/payments/{Id}/receipt/{Child}", null));

    [Fact]
    public void A_student_note_route_does_not_mistake_the_student_for_the_note()
    {
        Assert.Equal(new AuditTarget("student_notes", null), AuditTarget.Resolve($"/api/students/{Id}/notes", null));
        Assert.Equal(new AuditTarget("student_notes", Child), AuditTarget.Resolve($"/api/students/{Id}/notes/{Child}", null));
    }

    [Fact]
    public void A_teacher_note_route_is_audited_as_the_teacher() =>
        Assert.Equal(new AuditTarget("teachers", Id), AuditTarget.Resolve($"/api/teachers/{Id}/notes", null));

    [Theory]
    [InlineData("/api/admin/settings")]
    [InlineData("/api/branding")]
    [InlineData("/api/unknown")]
    [InlineData("/api")]
    public void Routes_without_a_known_table_have_no_target(string path) => Assert.Null(AuditTarget.Resolve(path, null));

    [Fact]
    public void The_trash_body_names_the_table_and_the_id() =>
        Assert.Equal(new AuditTarget("students", Id), AuditTarget.Resolve("/api/admin/trash", "{\"entityType\":\"student\",\"entityId\":\"" + Id + "\"}"));

    [Fact]
    public void A_trash_body_without_an_id_still_names_the_table() =>
        Assert.Equal(new AuditTarget("circles", null), AuditTarget.Resolve("/api/admin/trash", "{\"entityType\":\"circle\"}"));

    [Theory]
    [InlineData("{\"entityType\":\"nonsense\"}")]
    [InlineData("{\"entityType\":5}")]
    [InlineData("not json")]
    [InlineData(null)]
    public void A_trash_body_that_names_no_known_type_has_no_target(string? body) =>
        Assert.Null(AuditTarget.Resolve("/api/admin/trash", body));
}
