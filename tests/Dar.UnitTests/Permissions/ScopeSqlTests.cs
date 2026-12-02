using Dar.Common.Permissions;
using Npgsql;

namespace Dar.UnitTests.Permissions;

public sealed class ScopeSqlTests
{
    [Fact]
    public void CircleVisible_allows_everything_or_a_listed_circle()
    {
        Assert.Equal("(@scope_all OR c.id = ANY(@scope_circles))", ScopeSql.CircleVisible("c.id"));
    }

    [Fact]
    public void TeacherVisible_uses_the_teacher_list()
    {
        Assert.Equal("(@scope_all OR t.id = ANY(@scope_teachers))", ScopeSql.TeacherVisible("t.id"));
    }

    [Fact]
    public void StudentVisible_needs_a_live_enrollment_in_a_scoped_circle()
    {
        var sql = ScopeSql.StudentVisible("s.id");
        Assert.StartsWith("(@scope_all OR EXISTS(", sql);
        Assert.Contains("scope_ce.student_id=s.id", sql);
        Assert.Contains("scope_ce.is_trashed=FALSE AND scope_c.is_trashed=FALSE", sql);
        Assert.EndsWith("scope_c.id = ANY(@scope_circles)))", sql);
    }

    [Fact]
    public void Apply_replaces_every_token_and_leaves_other_text()
    {
        var sql = ScopeSql.Apply("WHERE {{CIRCLE:c.id}} AND {{TEACHER:t.id}} AND {{STUDENT:s.id}} AND x=@month");

        Assert.DoesNotContain("{{", sql);
        Assert.Contains(ScopeSql.CircleVisible("c.id"), sql);
        Assert.Contains(ScopeSql.TeacherVisible("t.id"), sql);
        Assert.Contains(ScopeSql.StudentVisible("s.id"), sql);
        Assert.EndsWith("AND x=@month", sql);
    }

    [Fact]
    public void Bind_for_all_scope_sends_empty_lists()
    {
        using var command = new NpgsqlCommand();
        ScopeSql.Bind(command, AccessScope.AllScope);

        Assert.Equal(true, command.Parameters["scope_all"].Value);
        Assert.Empty((Guid[])command.Parameters["scope_circles"].Value!);
        Assert.Empty((Guid[])command.Parameters["scope_teachers"].Value!);
    }

    [Fact]
    public void Bind_for_restricted_scope_sends_its_ids()
    {
        var circle = Guid.NewGuid();
        var teacher = Guid.NewGuid();
        using var command = new NpgsqlCommand();
        ScopeSql.Bind(command, new AccessScope(false, [circle], [teacher]));

        Assert.Equal(false, command.Parameters["scope_all"].Value);
        Assert.Equal([circle], (Guid[])command.Parameters["scope_circles"].Value!);
        Assert.Equal([teacher], (Guid[])command.Parameters["scope_teachers"].Value!);
    }
}
