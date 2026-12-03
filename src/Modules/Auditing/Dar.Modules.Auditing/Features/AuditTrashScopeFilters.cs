using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Auditing.Features;

/// <summary>
/// The scope rule of the audit and trash writes, as the legacy filter applied it: an account without scope rows (and users.manage)
/// passes; a restricted account may only touch a record that lies in its circles or teachers, and a record that cannot be traced to
/// one is refused (fail closed). Subclasses only say how the target is found.
/// </summary>
public abstract class AuditTrashScopeFilter : IEndpointFilter
{
    protected abstract Task<ScopeTarget?> ResolveAsync(NpgsqlConnection connection, EndpointFilterInvocationContext context, CancellationToken ct);

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        if (http.User.Identity?.IsAuthenticated != true) return await next(context);
        var db = http.RequestServices.GetRequiredService<NpgsqlDataSource>();
        await using var connection = await db.OpenConnectionAsync(http.RequestAborted);
        var scope = await ScopeLoader.LoadAsync(connection, http.User, http.RequestAborted);
        if (scope.All) return await next(context);
        var target = await ResolveAsync(connection, context, http.RequestAborted);
        return target is { } found && ScopedEntityRules.Allows(scope, found)
            ? await next(context)
            : Results.Json(new { message = UnscopedOnlyEndpointFilter.DeniedMessage }, statusCode: StatusCodes.Status403Forbidden);
    }

    protected static async Task<(string? Type, Guid? EntityId)?> ReadRowAsync(NpgsqlConnection connection, string sql, object id, bool entityIdMayBeNull, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("id", id);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return (reader.GetString(0), entityIdMayBeNull && reader.IsDBNull(1) ? null : reader.GetGuid(1));
    }
}

/// <summary>POST /api/admin/audit-log/{id}/restore-before: the record the audit row is about; a row without one is unlinked.</summary>
public sealed class AuditRestoreScopeFilter : AuditTrashScopeFilter
{
    protected override async Task<ScopeTarget?> ResolveAsync(NpgsqlConnection connection, EndpointFilterInvocationContext context, CancellationToken ct)
    {
        if (!long.TryParse(context.HttpContext.Request.RouteValues["id"]?.ToString(), out var auditId)) return ScopeTarget.UnlinkedTarget;
        var row = await ReadRowAsync(connection, "SELECT entity_type,entity_id FROM audit_log WHERE id=@id;", auditId, true, ct);
        return row is { EntityId: { } entityId } ? await EntityScopeTargets.ResolveAsync(connection, row.Value.Type, entityId, ct) : ScopeTarget.UnlinkedTarget;
    }
}

/// <summary>POST /api/admin/trash/{id}/restore and DELETE /api/admin/trash/{id}: the record the trash item holds; an unknown item is refused.</summary>
public sealed class TrashItemScopeFilter : AuditTrashScopeFilter
{
    protected override async Task<ScopeTarget?> ResolveAsync(NpgsqlConnection connection, EndpointFilterInvocationContext context, CancellationToken ct)
    {
        if (!Guid.TryParse(context.HttpContext.Request.RouteValues["id"]?.ToString(), out var id)) return null;
        var row = await ReadRowAsync(connection, "SELECT entity_type,entity_id FROM trash_items WHERE id=@id;", id, false, ct);
        return row is { EntityId: { } entityId } ? await EntityScopeTargets.ResolveAsync(connection, row.Value.Type, entityId, ct) : null;
    }
}

/// <summary>POST /api/admin/trash: the record named in the body (type and id); a body without an id is unlinked.</summary>
public sealed class TrashBodyScopeFilter : AuditTrashScopeFilter
{
    protected override async Task<ScopeTarget?> ResolveAsync(NpgsqlConnection connection, EndpointFilterInvocationContext context, CancellationToken ct)
    {
        var body = context.Arguments.OfType<Trash.TrashCreateRequest>().FirstOrDefault();
        return body is null ? ScopeTarget.UnlinkedTarget : await EntityScopeTargets.ResolveAsync(connection, body.EntityType, body.EntityId, ct);
    }
}
