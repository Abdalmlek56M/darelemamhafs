using Dar.Common.Audit;

namespace Dar.UnitTests.Auditing;

public sealed class AuditedTablesTests
{
    [Fact]
    public void Entity_type_aliases_match_the_labels_endpoints_write()
    {
        Assert.Equal(["student", "students"], AuditedTables.EntityTypes("students"));
        Assert.Equal(["circle", "circles"], AuditedTables.EntityTypes("circles"));
        Assert.Equal(["circle_schedule_slot", "schedule-slot", "schedule_slot", "circle_schedule_slots"], AuditedTables.EntityTypes("circle_schedule_slots"));
        Assert.Equal(["app_user", "app-user", "user", "app_users"], AuditedTables.EntityTypes("app_users"));
        Assert.Equal(["unknown_table"], AuditedTables.EntityTypes("unknown_table"));
    }

    [Fact]
    public void Only_descriptive_profile_columns_can_be_restored()
    {
        Assert.Equal(["circle_code", "name", "schedule_text"], AuditedTables.RestoreColumns["circles"]);
        Assert.DoesNotContain("monthly_fee", AuditedTables.RestoreColumns["circles"]);
        Assert.DoesNotContain("hourly_rate", AuditedTables.RestoreColumns["teachers"]);
        Assert.False(AuditedTables.RestoreColumns.ContainsKey("payments"));
    }

    [Theory]
    [InlineData("students", true)]
    [InlineData("circle_schedule_slots", true)]
    [InlineData("app_users", true)]
    [InlineData("audit_log", false)]
    [InlineData("students; DROP TABLE students", false)]
    public void Only_listed_tables_can_be_snapshotted(string table, bool allowed) => Assert.Equal(allowed, AuditedTables.CanSnapshot(table));

    [Fact]
    public void Every_trash_type_is_a_listed_table() =>
        Assert.All(AuditedTables.Trash.Values, table => Assert.True(AuditedTables.CanSnapshot(table)));
}
