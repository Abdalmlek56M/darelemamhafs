using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Auditing.Features.SystemAdmin;

/// <summary>
/// GET /api/admin/export (exports.manage, whole-school accounts only): every section is one jsonb document read in a single command. Secrets
/// are removed in SQL, audit and trash rows are redacted, and an account without finance.read gets the sections without money fields.
/// </summary>
public sealed class ExportHandler(NpgsqlDataSource db, ILogger<ExportHandler> logger)
{
    private static readonly string[] EntityTypes = ["student", "teacher", "circle"];

    public async Task<IResult> ExportAsync(string? scopes, string? entityType, Guid? entityId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var financeVisible = principal.HasClaim("permission", "finance.read");
        string[] tables;
        try { tables = BackupTables.ForExport((scopes ?? "all").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)); }
        catch (ArgumentException ex)
        {
            logger.LogWarning(ex, "Invalid export scopes request.");
            return Results.BadRequest(new ApiMessage("نطاق التصدير غير صالح. راجع الخيارات المحددة وحاول مرة أخرى."));
        }
        if (entityId.HasValue && entityType is null) return Results.BadRequest(new ApiMessage("حدد نوع السجل عند تصدير سجل بعينه."));
        if (entityType is not null && !EntityTypes.Contains(entityType, StringComparer.Ordinal)) return Results.BadRequest(new ApiMessage("نوع التصدير التفصيلي غير مدعوم."));
        if (entityType is not null) tables = BackupTables.TablesForEntityExport(entityType);

        var select = new StringBuilder("SELECT jsonb_build_object(");
        for (var index = 0; index < tables.Length; index++)
        {
            var table = tables[index];
            var predicate = entityType is null ? "TRUE" : entityId.HasValue ? ExportSql.EntityPredicate(table, entityType) : ExportSql.FamilyPredicate(table, entityType);
            if (index > 0) select.Append(',');
            select.Append('\'').Append(table).Append("', ").Append(ExportSql.Section(table, predicate));
        }
        select.Append(")::text, (SELECT brand_name FROM school_settings WHERE id=1);");
        await using var cmd = db.CreateCommand(select.ToString());
        if (entityId.HasValue) cmd.Parameters.AddWithValue("entityId", entityId.Value);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        var brand = reader.IsDBNull(1) ? "دار الإمام حفص للقرآن والتجويد" : reader.GetString(1);
        using var document = JsonDocument.Parse(reader.GetString(0));
        var sections = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
        foreach (var table in tables)
        {
            var tableJson = document.RootElement.TryGetProperty(table, out var section) ? section.GetRawText() : "[]";
            // Audit and trash rows may hold old request text or snapshots: hide secrets in every export.
            if (table is "audit_log" or "trash_items") tableJson = AuditRedaction.Sanitize(tableJson) ?? "[]";
            // app_users never carried financial columns, so it keeps the plain parse path.
            var json = table == "app_users" || financeVisible ? tableJson : AuditRedaction.WithoutFinancialFields(tableJson);
            sections[table] = Parse(json);
        }
        return Results.Ok(new ExportDocument(brand, DateTimeOffset.UtcNow, scopes ?? "all", entityType, entityId, sections));
    }

    private static JsonElement Parse(string? json)
    {
        using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(json) ? "[]" : json);
        return doc.RootElement.Clone();
    }
}
