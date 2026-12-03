using System.Security.Claims;
using Dar.Modules.Auditing.Features.AuditActions;
using Dar.Modules.Auditing.Features.Trash;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Npgsql;

namespace Dar.IntegrationTests.Auditing;

/// <summary>The trash and audit-restore writes on a disposable database: a move and its restore leave the record as it was, money never goes
/// to the trash, a type in any letter case is kept under one name, and restoring the values before a change writes only descriptive columns.</summary>
public sealed class TrashHandlerTests
{
    private static readonly Guid ActorId = Guid.Parse("7b000000-0000-4000-8000-0000000f1a06");

    /// <summary>The acting account must exist: trash and audit rows reference it.</summary>
    private static async Task EnsureActorAsync(NpgsqlDataSource db)
    {
        await using var insert = db.CreateCommand("INSERT INTO app_users(id, username, display_name, password_hash) VALUES (@id, 'zz_trash_actor', 'ZZ actor', 'not-a-real-hash') ON CONFLICT (id) DO NOTHING;");
        insert.Parameters.AddWithValue("id", ActorId);
        await insert.ExecuteNonQueryAsync();
    }

    private static ClaimsPrincipal Actor(params string[] codes) => new(new ClaimsIdentity(
        [new Claim(ClaimTypes.NameIdentifier, ActorId.ToString()), new Claim("display_name", "ZZ actor"), .. codes.Select(c => new Claim("permission", c))], "test"));

    private static int Status(IResult result) => result switch { ForbidHttpResult => 403, IStatusCodeHttpResult s => s.StatusCode ?? 200, _ => 200 };

    private static async Task<Guid> AddStudentAsync(NpgsqlDataSource db, string name)
    {
        await EnsureActorAsync(db);
        var id = Guid.NewGuid();
        await using var insert = db.CreateCommand("INSERT INTO students(id, student_code, full_name) VALUES (@id, @code, @name);");
        insert.Parameters.AddWithValue("id", id);
        insert.Parameters.AddWithValue("code", "ZZ-W6-" + id.ToString("N")[..10]);
        insert.Parameters.AddWithValue("name", name);
        await insert.ExecuteNonQueryAsync();
        return id;
    }

    private static async Task<T?> ScalarAsync<T>(NpgsqlDataSource db, string sql, Guid id)
    {
        await using var command = db.CreateCommand(sql);
        command.Parameters.AddWithValue("id", id);
        return await command.ExecuteScalarAsync() is T value ? value : default;
    }

    [Fact]
    public async Task A_student_moves_to_the_trash_and_comes_back_unchanged()
    {
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var student = await AddStudentAsync(db, "ZZ-TEST Trash Round Trip");
        var actor = Actor("trash.manage", "students.delete");

        var moved = await new TrashMoveHandler(db).MoveAsync(new TrashCreateRequest("student", student), actor, default);
        Assert.Equal(200, Status(moved));
        Assert.True(await ScalarAsync<bool>(db, "SELECT is_trashed FROM students WHERE id=@id", student));
        var trashId = await ScalarAsync<Guid>(db, "SELECT id FROM trash_items WHERE entity_id=@id AND restored_at IS NULL", student);

        var restored = await new TrashRestoreHandler(db).RestoreAsync(trashId, actor, default);
        Assert.Equal(200, Status(restored));
        Assert.False(await ScalarAsync<bool>(db, "SELECT is_trashed FROM students WHERE id=@id", student));
        Assert.Equal("ZZ-TEST Trash Round Trip", await ScalarAsync<string>(db, "SELECT full_name FROM students WHERE id=@id", student));
    }

    [Fact]
    public async Task A_type_in_capital_letters_is_kept_under_the_lower_case_name()
    {
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var student = await AddStudentAsync(db, "ZZ-TEST Mixed Case");
        var moved = await new TrashMoveHandler(db).MoveAsync(new TrashCreateRequest("STUDENT", student), Actor("trash.manage", "students.delete"), default);
        Assert.Equal(200, Status(moved));
        Assert.Equal("student", await ScalarAsync<string>(db, "SELECT entity_type FROM trash_items WHERE entity_id=@id", student));
    }

    [Fact]
    public async Task A_type_needs_its_own_delete_permission_and_an_unknown_type_is_refused()
    {
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var student = await AddStudentAsync(db, "ZZ-TEST No Right");
        var clerk = Actor("trash.manage");
        Assert.Equal(403, Status(await new TrashMoveHandler(db).MoveAsync(new TrashCreateRequest("student", student), clerk, default)));
        Assert.Equal(400, Status(await new TrashMoveHandler(db).MoveAsync(new TrashCreateRequest("student-x", student), clerk, default)));
        Assert.False(await ScalarAsync<bool>(db, "SELECT is_trashed FROM students WHERE id=@id", student));
    }

    [Fact]
    public async Task Money_never_goes_to_the_trash()
    {
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        await EnsureActorAsync(db);
        var result = await new TrashMoveHandler(db).MoveAsync(new TrashCreateRequest("Payment", Guid.NewGuid()), Actor("trash.manage", "finance.delete"), default);
        Assert.Equal(409, Status(result));
    }

    [Fact]
    public async Task Restoring_the_values_before_a_change_writes_descriptive_columns_once()
    {
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var student = await AddStudentAsync(db, "ZZ-TEST After Change");
        await using var seed = db.CreateCommand("""
            INSERT INTO audit_log(action_code, entity_type, entity_id, before_data, can_restore)
            VALUES ('student.update','students',@id,'{"student_code":"ZZ-W6-RESTORED","full_name":"ZZ-TEST Before Change","status":"active","joined_on":"2026-01-01"}'::jsonb,TRUE) RETURNING id;
            """);
        seed.Parameters.AddWithValue("id", student);
        var auditId = (long)(await seed.ExecuteScalarAsync())!;
        var handler = new AuditRestoreHandler(db);
        var actor = Actor("audit.restore");

        Assert.Equal(200, Status(await handler.RestoreBeforeAsync(auditId, actor, default)));
        Assert.Equal("ZZ-TEST Before Change", await ScalarAsync<string>(db, "SELECT full_name FROM students WHERE id=@id", student));
        Assert.Equal(404, Status(await handler.RestoreBeforeAsync(auditId, actor, default))); // like legacy: a restored row is no longer restorable
    }

    [Fact]
    public async Task A_snapshot_with_money_needs_the_finance_edit_right()
    {
        await using var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var student = await AddStudentAsync(db, "ZZ-TEST Money Snapshot");
        await using var seed = db.CreateCommand("""
            INSERT INTO audit_log(action_code, entity_type, entity_id, before_data, can_restore)
            VALUES ('student.update','students',@id,'{"full_name":"ZZ-TEST X","amount":50}'::jsonb,TRUE) RETURNING id;
            """);
        seed.Parameters.AddWithValue("id", student);
        var auditId = (long)(await seed.ExecuteScalarAsync())!;
        Assert.Equal(403, Status(await new AuditRestoreHandler(db).RestoreBeforeAsync(auditId, Actor("audit.restore"), default)));
        Assert.Equal("ZZ-TEST Money Snapshot", await ScalarAsync<string>(db, "SELECT full_name FROM students WHERE id=@id", student));
    }
}
