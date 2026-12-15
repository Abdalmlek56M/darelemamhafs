using System.Security.Claims;
using Dar.Modules.Auditing.Features.SystemAdmin;
using Microsoft.Extensions.Configuration;

namespace Dar.UnitTests.Auditing;

/// <summary>The fixed allow-lists and rules of backups, export and notifications, pinned to what the legacy host did.</summary>
public sealed class SystemAdminRulesTests
{
    [Fact]
    public void Backup_scopes_map_to_the_legacy_table_lists()
    {
        Assert.True(BackupTables.Knows("students"));
        Assert.True(BackupTables.Knows("ADMIN"));
        Assert.False(BackupTables.Knows("all"));
        Assert.False(BackupTables.Knows("nope"));
        var tables = BackupTables.ForScopes(["students", "teachers"]);
        Assert.Contains("payments", tables);
        Assert.Contains("teacher_notes", tables);
        Assert.Equal(tables.Length, tables.Distinct().Count());
    }

    [Fact]
    public void Export_all_adds_the_whole_school_tables_once_and_unknown_scopes_throw()
    {
        var all = BackupTables.ForExport([]);
        Assert.Contains("collection_reports", all);
        Assert.Contains("audit_log", all);
        Assert.Equal(all.Length, all.Distinct(StringComparer.OrdinalIgnoreCase).Count());
        Assert.Equal(all, BackupTables.ForExport(["all"]));
        var error = Assert.Throws<ArgumentException>(() => BackupTables.ForExport(["students", "nope"]));
        Assert.Equal("اختر قسمًا صحيحًا للتصدير.", error.Message);
        Assert.Throws<ArgumentException>(() => BackupTables.TablesForEntityExport("robot"));
    }

    [Theory]
    [InlineData("student")]
    [InlineData("teacher")]
    [InlineData("circle")]
    public void Entity_exports_have_a_predicate_for_every_table_and_never_a_free_text_one(string entityType)
    {
        foreach (var table in BackupTables.TablesForEntityExport(entityType))
        {
            foreach (var predicate in new[] { ExportSql.FamilyPredicate(table, entityType), ExportSql.EntityPredicate(table, entityType) })
                Assert.DoesNotContain(';', predicate);
        }
        Assert.Equal("FALSE", ExportSql.EntityPredicate("collection_reports", "circle"));
        Assert.Contains("password_hash", ExportSql.Section("students", "TRUE"));
        Assert.DoesNotContain("password_hash", ExportSql.Section("app_users", "TRUE"));
    }

    [Fact]
    public void Only_attendance_correct_or_users_manage_may_resolve_a_notification()
    {
        static ClaimsPrincipal With(params string[] permissions) =>
            new(new ClaimsIdentity(permissions.Select(p => new Claim("permission", p)), "test"));
        Assert.True(NotificationStore.CanResolve(With("attendance.edit")));
        Assert.True(NotificationStore.CanResolve(With("users.manage")));
        Assert.False(NotificationStore.CanResolve(With("attendance.correct")));
        Assert.False(NotificationStore.CanResolve(With("dashboard.read", "finance.read")));
    }

    [Fact]
    public void A_relative_backup_root_fails_closed_and_an_absolute_one_is_created()
    {
        var relative = new BackupRootResolver(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Backup:RootPath"] = "backups" }).Build());
        Assert.Throws<InvalidOperationException>(() => relative.Root);
        var folder = Path.Combine(Path.GetTempPath(), "dar-bx-" + Guid.NewGuid().ToString("N"));
        try
        {
            var absolute = new BackupRootResolver(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Backup:RootPath"] = folder }).Build());
            Assert.Equal(Path.GetFullPath(folder), absolute.Root);
            Assert.True(Directory.Exists(folder));
        }
        finally { if (Directory.Exists(folder)) Directory.Delete(folder); }
    }
}
