using System.Security.Claims;
using Dar.Modules.Identity.Features.AdminUsers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Npgsql;

namespace Dar.IntegrationTests.Identity;

/// <summary>
/// The users screen's writes on a disposable database: an account can never be stronger than the one editing it, a permission can
/// only be given by someone who holds it, nobody disables or demotes themselves or the last manager, the DELETE only disables, a
/// password change moves the session version and keeps the hash format, and the access update writes its audit row.
/// </summary>
public sealed class AdminUserHandlerTests
{
    private static readonly string[] Weak = ["dashboard.read", "users.manage"];

    private static ClaimsPrincipal Actor(Guid id, params string[] codes) => new(new ClaimsIdentity(
        [new Claim(ClaimTypes.NameIdentifier, id.ToString()), new Claim("display_name", "ZZ actor"), .. codes.Select(c => new Claim("permission", c))], "test"));

    private static (AdminUserHandler Handler, NpgsqlDataSource Db) Build()
    {
        var db = NpgsqlDataSource.Create(IntegrationDatabase.Require());
        var reader = new AdminUserReader(db);
        return (new AdminUserHandler(db, new AdminUserGuards(reader)), db);
    }

    private static int Status(IResult result) => result switch
    {
        IStatusCodeHttpResult s => s.StatusCode ?? 200,
        _ => 200
    };

    private static async Task<Guid> AddUserAsync(NpgsqlDataSource db, params string[] codes)
    {
        var id = Guid.NewGuid();
        await using var insert = db.CreateCommand("INSERT INTO app_users(id, username, display_name, password_hash) VALUES (@id, @name, 'ZZ-TEST', 'x');");
        insert.Parameters.AddWithValue("id", id);
        insert.Parameters.AddWithValue("name", "zz_w6_" + id.ToString("N")[..12]);
        await insert.ExecuteNonQueryAsync();
        foreach (var code in codes)
        {
            await using var grant = db.CreateCommand("INSERT INTO user_permissions(user_id, permission_code) VALUES (@id, @code);");
            grant.Parameters.AddWithValue("id", id);
            grant.Parameters.AddWithValue("code", code);
            await grant.ExecuteNonQueryAsync();
        }
        return id;
    }

    private static async Task<object?> ScalarAsync(NpgsqlDataSource db, string sql, Guid id)
    {
        await using var cmd = db.CreateCommand(sql);
        cmd.Parameters.AddWithValue("id", id);
        return await cmd.ExecuteScalarAsync();
    }

    private static AdminUserWriteRequest Edit(string[]? codes = null, bool active = true, string? password = null, string name = "ZZ edited") =>
        new("zz_w6_" + Guid.NewGuid().ToString("N")[..12], name, password, active, codes ?? ["dashboard.read"]);

    [Fact]
    public async Task An_account_stronger_than_the_actor_cannot_be_edited_access_changed_or_disabled()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        var (handler, db) = Build();
        await using var _ = db;
        var actor = await AddUserAsync(db, Weak);
        var stronger = await AddUserAsync(db, "dashboard.read", "audit.read");
        var principal = Actor(actor, Weak);

        Assert.Equal(403, Status(await handler.UpdateAsync(stronger, Edit(), principal, default)));
        Assert.Equal(403, Status(await handler.UpdateAccessAsync(stronger, new AdminUserAccessRequest(null, true, "ZZ"), principal, default)));
        Assert.Equal(403, Status(await handler.DeactivateAsync(stronger, principal, default)));
        Assert.Equal(true, await ScalarAsync(db, "SELECT is_active FROM app_users WHERE id=@id", stronger));
    }

    [Fact]
    public async Task A_permission_the_actor_does_not_hold_cannot_be_given_but_one_the_account_already_has_stays()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        var (handler, db) = Build();
        await using var _ = db;
        var actor = await AddUserAsync(db, Weak);
        var target = await AddUserAsync(db, "dashboard.read");
        var principal = Actor(actor, Weak);

        Assert.Equal(403, Status(await handler.UpdateAsync(target, Edit(codes: ["dashboard.read", "audit.read"]), principal, default)));
        Assert.Equal(200, Status(await handler.UpdateAsync(target, Edit(codes: ["dashboard.read"]), principal, default)));
        Assert.Equal(403, Status(await handler.CreateAsync(Edit(codes: ["audit.read"]) with { Password = "secret1" }, principal, default)));
    }

    [Fact]
    public async Task Nobody_disables_or_demotes_their_own_account_and_the_last_manager_stays()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        var (handler, db) = Build();
        await using var _ = db;
        var actor = await AddUserAsync(db, Weak);
        var principal = Actor(actor, Weak);

        Assert.Equal(409, Status(await handler.UpdateAsync(actor, Edit(active: false), principal, default)));
        Assert.Equal(409, Status(await handler.UpdateAsync(actor, Edit(codes: ["dashboard.read"]), principal, default)));
        Assert.Equal(409, Status(await handler.DeactivateAsync(actor, principal, default)));
        Assert.Equal(409, Status(await handler.UpdateAccessAsync(actor, new AdminUserAccessRequest(null, true, "ZZ"), principal, default)));
        Assert.Equal(true, await ScalarAsync(db, "SELECT is_active FROM app_users WHERE id=@id", actor));
    }

    [Fact]
    public async Task Delete_only_disables_and_ends_the_sessions_and_the_row_and_permissions_stay()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        var (handler, db) = Build();
        await using var _ = db;
        var actor = await AddUserAsync(db, Weak);
        var target = await AddUserAsync(db, "dashboard.read");
        var before = (int)(await ScalarAsync(db, "SELECT session_version FROM app_users WHERE id=@id", target))!;

        Assert.Equal(200, Status(await handler.DeactivateAsync(target, Actor(actor, Weak), default)));

        Assert.Equal(false, await ScalarAsync(db, "SELECT is_active FROM app_users WHERE id=@id", target));
        Assert.Equal(before + 1, (int)(await ScalarAsync(db, "SELECT session_version FROM app_users WHERE id=@id", target))!);
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM user_permissions WHERE user_id=@id", target));
        Assert.Equal(404, Status(await handler.DeactivateAsync(Guid.NewGuid(), Actor(actor, Weak), default)));
    }

    [Fact]
    public async Task A_new_password_is_stored_in_the_shared_format_and_ends_the_sessions_while_a_plain_edit_keeps_both()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        var (handler, db) = Build();
        await using var _ = db;
        var actor = await AddUserAsync(db, Weak);
        var target = await AddUserAsync(db, "dashboard.read");
        var principal = Actor(actor, Weak);
        var version = (int)(await ScalarAsync(db, "SELECT session_version FROM app_users WHERE id=@id", target))!;

        Assert.Equal(200, Status(await handler.UpdateAsync(target, Edit(), principal, default)));
        Assert.Equal("x", await ScalarAsync(db, "SELECT password_hash FROM app_users WHERE id=@id", target));
        Assert.Equal(version, (int)(await ScalarAsync(db, "SELECT session_version FROM app_users WHERE id=@id", target))!);

        Assert.Equal(200, Status(await handler.UpdateAsync(target, Edit(password: "newsecret"), principal, default)));
        Assert.StartsWith("pbkdf2-sha256$210000$", (string)(await ScalarAsync(db, "SELECT password_hash FROM app_users WHERE id=@id", target))!);
        Assert.Equal(version + 1, (int)(await ScalarAsync(db, "SELECT session_version FROM app_users WHERE id=@id", target))!);
    }

    [Fact]
    public async Task Access_update_replaces_the_scope_and_writes_its_audit_row_in_the_same_transaction()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        var (handler, db) = Build();
        await using var _ = db;
        var actor = await AddUserAsync(db, Weak);
        var target = await AddUserAsync(db, "dashboard.read");
        var principal = Actor(actor, Weak);

        Assert.Equal(200, Status(await handler.UpdateAccessAsync(target, new AdminUserAccessRequest(null, true, "  ZZ away  "), principal, default)));
        Assert.Equal("ZZ away", await ScalarAsync(db, "SELECT lock_reason FROM app_users WHERE id=@id", target));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM audit_log WHERE action_code='user.access.update' AND entity_id=@id", target));
        Assert.Equal(400, Status(await handler.UpdateAccessAsync(target, new AdminUserAccessRequest(null, true, null, [Guid.NewGuid()]), principal, default)));
        Assert.Equal(1L, await ScalarAsync(db, "SELECT count(*) FROM audit_log WHERE action_code='user.access.update' AND entity_id=@id", target));
    }

    [Fact]
    public async Task One_teacher_links_to_one_account_only()
    {
        if (string.IsNullOrWhiteSpace(IntegrationDatabase.Require())) return;
        var (handler, db) = Build();
        await using var _ = db;
        var actor = await AddUserAsync(db, Weak);
        var (first, second) = (await AddUserAsync(db, "dashboard.read"), await AddUserAsync(db, "dashboard.read"));
        var teacher = Guid.NewGuid();
        await using (var add = db.CreateCommand("INSERT INTO teachers(id, teacher_code, full_name, status, hourly_rate) VALUES (@id, @code, 'ZZ-TEST', 'active', 10);"))
        {
            add.Parameters.AddWithValue("id", teacher);
            add.Parameters.AddWithValue("code", "TW6-" + teacher.ToString("N")[..10]);
            await add.ExecuteNonQueryAsync();
        }
        var principal = Actor(actor, Weak);

        Assert.Equal(200, Status(await handler.UpdateAccessAsync(first, new AdminUserAccessRequest(teacher, false, null), principal, default)));
        Assert.Equal(409, Status(await handler.UpdateAccessAsync(second, new AdminUserAccessRequest(teacher, false, null), principal, default)));
    }
}
