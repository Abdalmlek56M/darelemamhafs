namespace Dar.Modules.Identity.Features.Settings;

/// <summary>GET /api/branding: what the login screen and the header show. Property order equals the legacy JSON.</summary>
public sealed record BrandingResponse(string BrandName, string? LogoDataUrl, string? FacebookUrl, string? TiktokUrl, string? WhatsappUrl);

/// <summary>GET /api/admin/settings.</summary>
public sealed record AdminSettingsResponse(
    string BrandName, string? LogoDataUrl, string FacebookUrl, string TiktokUrl, string WhatsappUrl, int TrashRetentionDays, DateTimeOffset UpdatedAt,
    string WhatsappTemplateAbsence, string WhatsappTemplateUnpaid, string WhatsappTemplateTeacherFollowup, string WhatsappTemplateStudentFollowup,
    string TeacherNotesBanner, bool TeacherNotesBannerActive);

/// <summary>Body of PUT /api/admin/settings. A text left out (null) keeps the saved value.</summary>
public sealed record AdminSettingsWriteRequest(
    string BrandName, string? LogoDataUrl, bool ClearLogo, string? FacebookUrl, string? TiktokUrl, string? WhatsappUrl, int TrashRetentionDays,
    string? WhatsappTemplateAbsence = null, string? WhatsappTemplateUnpaid = null, string? WhatsappTemplateTeacherFollowup = null,
    string? WhatsappTemplateStudentFollowup = null, string? TeacherNotesBanner = null, bool? TeacherNotesBannerActive = null);

public sealed record SettingsSaved(bool Saved, string Message);

/// <summary>Body of PUT /api/auth/profile/avatar.</summary>
public sealed record ProfileAvatarRequest(string DataUrl);

public sealed record AvatarSaved(bool Saved);

public sealed record MediaStatus(string RootPath, MediaCounts FileBacked, MediaCounts Pending);

public sealed record MediaCounts(int Receipts, int Avatars, int Logos);
