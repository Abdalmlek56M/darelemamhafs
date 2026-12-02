using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Npgsql;

namespace Dar.IntegrationTests.Auditing;

/// <summary>
/// Characterizes the audit middleware on a real database: the same audit rows, redaction, actor and entity
/// fields the legacy host wrote. A tiny pipeline stands in for the host: a fixed signed-in actor, the
/// audit middleware, and stub endpoints that change the same tables the real ones do.
/// </summary>
public sealed class AuditMiddlewareTests
{
    private static readonly Guid ActorId = Guid.Parse("7a000000-0000-4000-8000-00000000a001");

    private sealed class Host(IHost inner, NpgsqlDataSource db) : IAsyncDisposable
    {
        public NpgsqlDataSource Db { get; } = db;
        public HttpClient Client { get; } = inner.GetTestClient();
        public async ValueTask DisposeAsync() { Client.Dispose(); await inner.StopAsync(); inner.Dispose(); await Db.DisposeAsync(); }
    }

    private static async Task<Host?> StartAsync(Action<IEndpointRouteBuilder> map)
    {
        var connection = IntegrationDatabase.Require();
        if (string.IsNullOrWhiteSpace(connection)) return null;
        var db = NpgsqlDataSource.Create(connection);
        await using (var actor = db.CreateCommand("""
            INSERT INTO app_users(id, username, display_name, password_hash, is_active)
            VALUES (@id, 'zz_audit_actor', 'ZZ Audit Actor', 'x', FALSE) ON CONFLICT DO NOTHING;
            """))
        {
            actor.Parameters.AddWithValue("id", ActorId);
            await actor.ExecuteNonQueryAsync();
        }
        var host = await new HostBuilder().ConfigureWebHost(web => web
            .UseTestServer()
            .ConfigureServices(services => { services.AddSingleton(db); services.AddRouting(); })
            .Configure(app =>
            {
                app.Use((context, next) =>
                {
                    context.User = new ClaimsPrincipal(new ClaimsIdentity(
                        [new Claim(ClaimTypes.NameIdentifier, ActorId.ToString()), new Claim(ClaimTypes.Name, "zz_audit_actor"), new Claim("display_name", "ZZ Audit Actor")], "test"));
                    return next();
                });
                app.UseAuditTrail();
                app.UseRouting();
                app.UseEndpoints(map);
            })).StartAsync();
        return new Host(host, db);
    }

    private static async Task<Guid> InsertCircleAsync(NpgsqlDataSource db, string name)
    {
        await using var command = db.CreateCommand("INSERT INTO circles(circle_code,name,is_active,starts_on) VALUES(@code,@name,TRUE,DATE '2026-01-01') RETURNING id;");
        command.Parameters.AddWithValue("code", "ZZAUD-" + Guid.NewGuid().ToString("N")[..10]);
        command.Parameters.AddWithValue("name", name);
        return (Guid)(await command.ExecuteScalarAsync())!;
    }

    private static async Task<List<JsonElement>> AuditRowsAsync(NpgsqlDataSource db, Guid entityId)
    {
        await using var command = db.CreateCommand("""
            SELECT jsonb_build_object('action',action_code,'entityType',entity_type,'actor',actor_user_id,'actorName',actor_display_name,
              'path',request_path,'method',http_method,'canRestore',can_restore,'before',before_data,'after',after_data,'details',details)::text
            FROM audit_log WHERE entity_id=@id ORDER BY id;
            """);
        command.Parameters.AddWithValue("id", entityId);
        var rows = new List<JsonElement>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync()) rows.Add(JsonDocument.Parse(reader.GetString(0)).RootElement.Clone());
        return rows;
    }

    private static Task SetNameAsync(NpgsqlDataSource db, Guid id, string name) =>
        db.CreateCommand($"UPDATE circles SET name='{name}',updated_at=now() WHERE id='{id}';").ExecuteNonQueryAsync();

    [Fact]
    public async Task A_put_without_an_explicit_audit_row_gets_a_generic_row_with_both_snapshots()
    {
        await using var host = await StartAsync(endpoints => endpoints.MapPut("/api/circles/{id:guid}", async (Guid id, NpgsqlDataSource db) =>
        {
            await SetNameAsync(db, id, "ZZ Audit After");
            return Results.Ok(new { id });
        }));
        if (host is null) return;
        var circle = await InsertCircleAsync(host.Db, "ZZ Audit Before");

        var response = await host.Client.PutAsJsonAsync($"/api/circles/{circle}", new { name = "ZZ Audit After", password = "must-not-be-kept" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var row = Assert.Single(await AuditRowsAsync(host.Db, circle));
        Assert.Equal("api.put", row.GetProperty("action").GetString());
        Assert.Equal("circles", row.GetProperty("entityType").GetString());
        Assert.Equal(ActorId, row.GetProperty("actor").GetGuid());
        Assert.Equal("ZZ Audit Actor", row.GetProperty("actorName").GetString());
        Assert.Equal($"/api/circles/{circle}", row.GetProperty("path").GetString());
        Assert.Equal("PUT", row.GetProperty("method").GetString());
        Assert.True(row.GetProperty("canRestore").GetBoolean());
        Assert.Equal("ZZ Audit Before", row.GetProperty("before").GetProperty("name").GetString());
        Assert.Equal("ZZ Audit After", row.GetProperty("after").GetProperty("name").GetString());
        var details = row.GetProperty("details");
        Assert.Equal(200, details.GetProperty("statusCode").GetInt32());
        Assert.DoesNotContain("must-not-be-kept", details.GetRawText());
        Assert.Equal("ZZ Audit After", details.GetProperty("request").GetProperty("name").GetString());
    }

    [Fact]
    public async Task A_post_takes_the_new_id_from_the_answer_and_has_no_before_snapshot()
    {
        Guid created = Guid.Empty;
        await using var host = await StartAsync(endpoints => endpoints.MapPost("/api/circles", async (NpgsqlDataSource db) =>
        {
            created = await InsertCircleAsync(db, "ZZ Audit Created");
            return Results.Created($"/api/circles/{created}", new { id = created });
        }));
        if (host is null) return;

        var response = await host.Client.PostAsJsonAsync("/api/circles", new { name = "ZZ Audit Created" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var row = Assert.Single(await AuditRowsAsync(host.Db, created));
        Assert.Equal("api.post", row.GetProperty("action").GetString());
        Assert.Equal(JsonValueKind.Null, row.GetProperty("before").ValueKind);
        Assert.Equal("ZZ Audit Created", row.GetProperty("after").GetProperty("name").GetString());
        Assert.False(row.GetProperty("canRestore").GetBoolean());
        Assert.False(string.IsNullOrEmpty(row.GetProperty("details").GetProperty("note").GetString()));
    }

    [Fact]
    public async Task An_id_one_level_down_in_circle_is_found()
    {
        Guid created = Guid.Empty;
        await using var host = await StartAsync(endpoints => endpoints.MapPost("/api/circles/with-schedule", async (NpgsqlDataSource db) =>
        {
            created = await InsertCircleAsync(db, "ZZ Audit Nested");
            return Results.Created($"/api/circles/{created}", new { circle = new { id = created }, slots = Array.Empty<object>() });
        }));
        if (host is null) return;

        await host.Client.PostAsJsonAsync("/api/circles/with-schedule", new { name = "ZZ Audit Nested" });

        var row = Assert.Single(await AuditRowsAsync(host.Db, created));
        Assert.Equal("api.post", row.GetProperty("action").GetString());
        Assert.Equal("ZZ Audit Nested", row.GetProperty("after").GetProperty("name").GetString());
    }

    [Fact]
    public async Task An_explicit_audit_row_is_enriched_instead_of_duplicated()
    {
        Guid created = Guid.Empty;
        await using var host = await StartAsync(endpoints => endpoints.MapPost("/api/circles", async (NpgsqlDataSource db) =>
        {
            created = await InsertCircleAsync(db, "ZZ Audit Explicit");
            await AuditLogWriter.WriteAsync(db, ActorId, null, "circle.create", "circle", created, detailsJson: "{\"atomic\":true}");
            return Results.Created($"/api/circles/{created}", new { id = created });
        }));
        if (host is null) return;

        await host.Client.PostAsJsonAsync("/api/circles", new { name = "ZZ Audit Explicit" });

        var row = Assert.Single(await AuditRowsAsync(host.Db, created));
        Assert.Equal("circle.create", row.GetProperty("action").GetString());
        Assert.Equal("/api/circles", row.GetProperty("path").GetString());
        Assert.Equal("POST", row.GetProperty("method").GetString());
        Assert.Equal("ZZ Audit Actor", row.GetProperty("actorName").GetString());
        Assert.True(row.GetProperty("details").GetProperty("atomic").GetBoolean());
        Assert.Equal("ZZ Audit Explicit", row.GetProperty("after").GetProperty("name").GetString());
    }

    [Fact]
    public async Task A_failed_request_writes_no_audit_row()
    {
        await using var host = await StartAsync(endpoints => endpoints.MapPut("/api/circles/{id:guid}", () => Results.BadRequest(new { message = "x" })));
        if (host is null) return;
        var circle = await InsertCircleAsync(host.Db, "ZZ Audit Failed");

        var response = await host.Client.PutAsJsonAsync($"/api/circles/{circle}", new { name = "n" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await AuditRowsAsync(host.Db, circle));
    }

    [Fact]
    public async Task A_direct_delete_is_refused_and_leaves_the_record_and_the_log_alone()
    {
        await using var host = await StartAsync(endpoints => endpoints.MapDelete("/api/circles/{id:guid}", () => Results.NoContent()));
        if (host is null) return;
        var circle = await InsertCircleAsync(host.Db, "ZZ Audit Delete");

        var response = await host.Client.DeleteAsync($"/api/circles/{circle}");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(AuditMiddleware.DirectDeleteMessage, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString());
        Assert.Empty(await AuditRowsAsync(host.Db, circle));
    }
}
