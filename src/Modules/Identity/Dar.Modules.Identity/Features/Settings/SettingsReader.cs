using Npgsql;

namespace Dar.Modules.Identity.Features.Settings;

/// <summary>Reads the single school_settings row for the public branding and the settings screen.</summary>
public sealed class SettingsReader(NpgsqlDataSource db, LogoReader logos)
{
    public const string DefaultBrandName = "دار الإمام حفص للقرآن والتجويد";

    public async Task<BrandingResponse> BrandingAsync(CancellationToken ct)
    {
        await using var command = db.CreateCommand("SELECT brand_name,logo_file_path,logo_content_type,(logo_data IS NOT NULL),facebook_url,tiktok_url,whatsapp_url FROM school_settings WHERE id=1;");
        string name; string? path, type, facebook, tiktok, whatsapp; bool legacy;
        await using (var reader = await command.ExecuteReaderAsync(ct))
        {
            if (!await reader.ReadAsync(ct)) return new BrandingResponse(DefaultBrandName, null, null, null, null);
            name = reader.GetString(0); path = Text(reader, 1); type = Text(reader, 2); legacy = reader.GetBoolean(3);
            facebook = Text(reader, 4); tiktok = Text(reader, 5); whatsapp = Text(reader, 6);
        }
        return new BrandingResponse(name, await logos.ReadAsync(path, type, legacy, ct), facebook, tiktok, whatsapp);
    }

    /// <summary>Null when the settings row does not exist (the screen then answers a 500 problem, as the legacy API does).</summary>
    public async Task<AdminSettingsResponse?> AdminAsync(CancellationToken ct)
    {
        await using var command = db.CreateCommand("SELECT brand_name,logo_file_path,logo_content_type,(logo_data IS NOT NULL),facebook_url,tiktok_url,whatsapp_url,trash_retention_days,updated_at,whatsapp_template_absence,whatsapp_template_unpaid,whatsapp_template_teacher_followup,whatsapp_template_student_followup,teacher_notes_banner,teacher_notes_banner_active FROM school_settings WHERE id=1;");
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        var (path, type, legacy) = (Text(reader, 1), Text(reader, 2), reader.GetBoolean(3));
        var row = new AdminSettingsResponse(reader.GetString(0), null, Text(reader, 4) ?? "", Text(reader, 5) ?? "", Text(reader, 6) ?? "", reader.GetInt32(7),
            reader.GetFieldValue<DateTimeOffset>(8), reader.GetString(9), reader.GetString(10), reader.GetString(11), reader.GetString(12), reader.GetString(13), reader.GetBoolean(14));
        await reader.CloseAsync();
        return row with { LogoDataUrl = await logos.ReadAsync(path, type, legacy, ct) };
    }

    private static string? Text(NpgsqlDataReader reader, int ordinal) => reader.IsDBNull(ordinal) ? null : reader.GetString(ordinal);
}
