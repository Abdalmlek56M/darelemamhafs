using System.Reflection;
using Npgsql;
using Dar.Common.Permissions;

namespace DarEltahfeez.Api.Scoping;

internal static class AuditTrashScopeResolver
{
    public static async Task<ScopeTarget?> ResolveAuditAsync(NpgsqlConnection connection, long id)
    {
        string? type = null; Guid? entityId = null;
        await using (var command = new NpgsqlCommand("SELECT entity_type,entity_id FROM audit_log WHERE id=@id;", connection))
        {
            command.Parameters.AddWithValue("id", id);
            await using var reader = await command.ExecuteReaderAsync();
            if (await reader.ReadAsync()) { type = reader.GetString(0); entityId = reader.IsDBNull(1) ? null : reader.GetGuid(1); }
        }
        return entityId is { } value ? await EntityTargetAsync(connection, type, value) : ScopeTarget.UnlinkedTarget;
    }

    public static async Task<ScopeTarget?> ResolveTrashAsync(NpgsqlConnection connection, Guid id)
    {
        string? type = null; Guid? entityId = null;
        await using (var command = new NpgsqlCommand("SELECT entity_type,entity_id FROM trash_items WHERE id=@id;", connection))
        {
            command.Parameters.AddWithValue("id", id);
            await using var reader = await command.ExecuteReaderAsync();
            if (await reader.ReadAsync()) { type = reader.GetString(0); entityId = reader.GetGuid(1); }
        }
        return entityId is { } value ? await EntityTargetAsync(connection, type, value) : null;
    }

    /// <summary>
    /// Ids of the open trash items a scoped account may see: the same per-item rule that guards restore and purge,
    /// so the list never shows a name the account could not act on. Callers skip this for an unrestricted scope.
    /// </summary>
    public static async Task<Guid[]> AllowedTrashIdsAsync(NpgsqlConnection connection, AccessScope scope, CancellationToken ct)
    {
        var open = new List<(Guid Id, string Type, Guid EntityId)>();
        await using (var command = new NpgsqlCommand("SELECT id,entity_type,entity_id FROM trash_items WHERE restored_at IS NULL AND purged_at IS NULL;", connection))
        await using (var reader = await command.ExecuteReaderAsync(ct))
            while (await reader.ReadAsync(ct)) open.Add((reader.GetGuid(0), reader.GetString(1), reader.GetGuid(2)));
        var allowed = new List<Guid>();
        foreach (var item in open)
            if (ScopedEntityRules.Allows(scope, await EntityTargetAsync(connection, item.Type, item.EntityId))) allowed.Add(item.Id);
        return [.. allowed];
    }

    public static async Task<ScopeTarget> ResolveTrashBodyAsync(NpgsqlConnection connection, EndpointFilterInvocationContext context)
    {
        var body = context.Arguments.FirstOrDefault(arg => arg?.GetType().Name == "TrashCreateRequest");
        var type = body?.GetType().GetProperty("EntityType", BindingFlags.Public | BindingFlags.Instance)?.GetValue(body) as string;
        var entityId = body?.GetType().GetProperty("EntityId", BindingFlags.Public | BindingFlags.Instance)?.GetValue(body);
        return entityId is Guid guid ? await EntityTargetAsync(connection, type, guid) : ScopeTarget.UnlinkedTarget;
    }

    /// <summary>The ownership lookup now lives in Dar.Common so both hosts use the same statements.</summary>
    public static Task<ScopeTarget> EntityTargetAsync(NpgsqlConnection connection, string? rawType, Guid id) =>
        EntityScopeTargets.ResolveAsync(connection, rawType, id);
}
