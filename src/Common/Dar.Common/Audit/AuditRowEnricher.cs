using System.Text.Json;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Common.Audit;

/// <summary>What the middleware knows about one finished write request.</summary>
internal sealed record AuditedRequest(
    string Path, string Method, int StatusCode, string? RequestBody, AuditTarget Target, Guid? EntityId,
    string? Before, string? After, Guid? ActorId, string ActorName, DateTimeOffset StartedAt);

/// <summary>
/// Writes the detailed audit row of a write request. When the endpoint already wrote an explicit row for
/// the same entity and actor within the request, that row is enriched (path, method, snapshots, details);
/// otherwise a generic row api.{method} is inserted.
/// </summary>
internal static class AuditRowEnricher
{
    private const string EnrichSql = """
        WITH candidate AS (
          SELECT id FROM audit_log
          WHERE @entityId::uuid IS NOT NULL
            AND entity_id = @entityId
            AND entity_type = ANY(@entityTypes)
            AND actor_user_id IS NOT DISTINCT FROM @actor
            AND request_path IS NULL AND http_method IS NULL
            AND occurred_at >= @started - interval '1 second'
            AND occurred_at <= now()
            AND before_data IS NULL AND after_data IS NULL
          ORDER BY occurred_at DESC,id DESC LIMIT 1
        )
        UPDATE audit_log SET actor_display_name=@actorName,request_path=@path,http_method=@method,
          before_data=COALESCE(before_data,@before::jsonb),after_data=COALESCE(@after::jsonb,after_data),
          can_restore=@canRestore,details=COALESCE(details,'{}'::jsonb)||@details::jsonb
        WHERE id IN (SELECT id FROM candidate) RETURNING id;
        """;

    public static async Task WriteAsync(NpgsqlDataSource db, AuditedRequest request, CancellationToken ct)
    {
        var canRestore = request.Before is not null && request.After is not null &&
            (request.Method is "PUT" or "PATCH") && AuditedTables.RestoreColumns.ContainsKey(request.Target.Table);
        var details = DetailsJson(request);
        await using var command = db.CreateCommand(EnrichSql);
        command.Parameters.AddWithValue("entityId", DbGuid(request.EntityId));
        command.Parameters.Add("entityTypes", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = AuditedTables.EntityTypes(request.Target.Table);
        command.Parameters.AddWithValue("actor", DbGuid(request.ActorId));
        command.Parameters.AddWithValue("actorName", request.ActorName);
        command.Parameters.AddWithValue("path", request.Path);
        command.Parameters.AddWithValue("method", request.Method);
        command.Parameters.AddWithValue("started", request.StartedAt);
        command.Parameters.AddWithValue("before", (object?)request.Before ?? DBNull.Value);
        command.Parameters.AddWithValue("after", (object?)request.After ?? DBNull.Value);
        command.Parameters.AddWithValue("canRestore", canRestore);
        command.Parameters.AddWithValue("details", NpgsqlDbType.Jsonb, details);
        if (await command.ExecuteScalarAsync(ct) is not null) return;

        await AuditLogWriter.WriteAsync(db, request.ActorId, request.ActorName, $"api.{request.Method.ToLowerInvariant()}",
            request.Target.Table, request.EntityId, detailsJson: details, beforeJson: request.Before, afterJson: request.After,
            requestPath: request.Path, httpMethod: request.Method, canRestore: canRestore, cancellationToken: ct);
    }

    private static string DetailsJson(AuditedRequest request) => JsonSerializer.Serialize(new
    {
        path = request.Path,
        method = request.Method,
        statusCode = request.StatusCode,
        request = request.RequestBody is null ? (JsonElement?)null : JsonDocument.Parse(AuditRedaction.RequestPayload(request.RequestBody)).RootElement.Clone(),
        note = request.Before is null ? "لا توجد لقطة سابقة لهذا النوع من العمليات." : null
    });

    private static object DbGuid(Guid? value) => value is Guid guid ? guid : DBNull.Value;
}
