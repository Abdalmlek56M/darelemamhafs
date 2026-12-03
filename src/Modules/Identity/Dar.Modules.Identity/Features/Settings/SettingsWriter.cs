using Dar.Common.Media;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Modules.Identity.Features.Settings;

/// <summary>The UPDATE of the settings row and the snapshot the audit row keeps before and after it. SQL moved unchanged from the legacy API.</summary>
public sealed class SettingsWriter(NpgsqlDataSource db)
{
    private const string Update = """
        UPDATE school_settings SET brand_name=@name,
          logo_data=CASE WHEN @clearLogo THEN NULL ELSE logo_data END,
          logo_file_path=CASE WHEN @clearLogo THEN NULL WHEN @newLogo THEN @path ELSE logo_file_path END,
          logo_size_bytes=CASE WHEN @clearLogo THEN NULL WHEN @newLogo THEN @size ELSE logo_size_bytes END,
          logo_content_type=CASE WHEN @clearLogo THEN NULL WHEN @newLogo THEN @contentType ELSE logo_content_type END,
          facebook_url=@facebook,tiktok_url=@tiktok,whatsapp_url=@whatsapp,
          whatsapp_template_absence=COALESCE(@waAbsence,whatsapp_template_absence),
          whatsapp_template_unpaid=COALESCE(@waUnpaid,whatsapp_template_unpaid),
          whatsapp_template_teacher_followup=COALESCE(@waTeacher,whatsapp_template_teacher_followup),
          whatsapp_template_student_followup=COALESCE(@waStudent,whatsapp_template_student_followup),
          teacher_notes_banner=COALESCE(@notesBanner,teacher_notes_banner),
          teacher_notes_banner_active=COALESCE(@notesBannerActive,teacher_notes_banner_active),
          trash_retention_days=@retention,
          updated_by=@actor,updated_at=now() WHERE id=1;
        """;

    private const string Snapshot = "SELECT jsonb_build_object('brand_name',brand_name,'has_logo',(logo_data IS NOT NULL OR logo_file_path IS NOT NULL),'logo_content_type',logo_content_type,'facebook_url',facebook_url,'tiktok_url',tiktok_url,'whatsapp_url',whatsapp_url,'trash_retention_days',trash_retention_days,'whatsapp_template_absence',whatsapp_template_absence,'whatsapp_template_unpaid',whatsapp_template_unpaid,'whatsapp_template_teacher_followup',whatsapp_template_teacher_followup,'whatsapp_template_student_followup',whatsapp_template_student_followup,'teacher_notes_banner',teacher_notes_banner,'teacher_notes_banner_active',teacher_notes_banner_active)::text FROM school_settings WHERE id=1;";

    public async Task<string?> SnapshotAsync(CancellationToken ct)
    {
        await using var command = db.CreateCommand(Snapshot);
        return (string?)await command.ExecuteScalarAsync(ct);
    }

    public async Task SaveAsync(AdminSettingsWriteRequest request, MediaFileWriteResult? logo, Guid? actor, CancellationToken ct)
    {
        await using var command = db.CreateCommand(Update);
        var p = command.Parameters;
        p.AddWithValue("name", request.BrandName.Trim()); p.AddWithValue("clearLogo", request.ClearLogo); p.AddWithValue("newLogo", logo is not null);
        // Explicit types keep the CASE expressions typed even when a parameter is DBNull.
        p.Add("path", NpgsqlDbType.Text).Value = (object?)logo?.RelativePath ?? DBNull.Value;
        p.Add("size", NpgsqlDbType.Bigint).Value = (object?)logo?.SizeBytes ?? DBNull.Value;
        p.Add("contentType", NpgsqlDbType.Text).Value = (object?)logo?.ContentType ?? DBNull.Value;
        p.AddWithValue("facebook", NullIfEmpty(request.FacebookUrl)); p.AddWithValue("tiktok", NullIfEmpty(request.TiktokUrl)); p.AddWithValue("whatsapp", NullIfEmpty(request.WhatsappUrl));
        Text(p, "waAbsence", request.WhatsappTemplateAbsence); Text(p, "waUnpaid", request.WhatsappTemplateUnpaid);
        Text(p, "waTeacher", request.WhatsappTemplateTeacherFollowup); Text(p, "waStudent", request.WhatsappTemplateStudentFollowup);
        Text(p, "notesBanner", request.TeacherNotesBanner);
        p.AddWithValue("notesBannerActive", NpgsqlDbType.Boolean, (object?)request.TeacherNotesBannerActive ?? DBNull.Value);
        p.AddWithValue("retention", request.TrashRetentionDays);
        p.AddWithValue("actor", actor is { } id ? id : DBNull.Value);
        await command.ExecuteNonQueryAsync(ct);
    }

    private static object NullIfEmpty(string? value) => string.IsNullOrWhiteSpace(value) ? DBNull.Value : value.Trim();

    private static void Text(NpgsqlParameterCollection parameters, string name, string? value) =>
        parameters.AddWithValue(name, NpgsqlDbType.Text, (object?)value?.Trim() ?? DBNull.Value);
}
