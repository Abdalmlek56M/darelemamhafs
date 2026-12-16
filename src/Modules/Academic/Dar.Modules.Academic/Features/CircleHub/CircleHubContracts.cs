namespace Dar.Modules.Academic.Features.CircleHub;

public sealed record PublicCircleInviteResponse(
    Guid CircleId,
    string CircleName,
    string? CircleCode,
    string? TeacherName,
    string? ScheduleText,
    string CircleType,
    bool IsChildren,
    string? Description,
    bool InviteEnabled,
    bool IsActive,
    bool Authenticated,
    bool ProfileCompleted,
    bool StudentAccount,
    string MembershipStatus, // "none" | "member" | "pending" | "rejected"
    Guid? PendingRequestId,
    string? ReviewNote,
    string? AudienceGender = null,
    bool GenderMismatch = false);

public sealed record SubmitJoinRequestBody(string? Note = null);

public sealed record CircleInviteSettingsResponse(
    Guid CircleId,
    string CircleName,
    string InviteCode,
    bool InviteEnabled,
    bool ChatLocked,
    string? Description);

public sealed record UpdateCircleInviteBody(
    bool? InviteEnabled = null,
    bool RegenerateCode = false,
    string? Description = null);

public sealed record CircleJoinRequestItem(
    Guid Id,
    Guid CircleId,
    string CircleName,
    Guid UserId,
    string ApplicantName,
    string? ApplicantEmail,
    string? Country,
    string? Nationality,
    string? DateOfBirth,
    string? Phone,
    string? WhatsappPhone,
    string? TelegramHandle,
    string? NativeLanguage,
    string? MaritalStatus,
    string? Note,
    string Status,
    string? ReviewNote,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ReviewedAt);

public sealed record MyJoinRequestItem(
    Guid Id,
    Guid CircleId,
    string CircleName,
    string? TeacherName,
    string Status,
    string? Note,
    string? ReviewNote,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ReviewedAt);

public sealed record ReviewJoinRequestBody(string? ReviewNote = null);

public sealed record CircleMessageItem(
    Guid Id,
    Guid CircleId,
    Guid AuthorUserId,
    string AuthorName,
    string AuthorRole,
    string Body,
    bool IsPinned,
    DateTimeOffset CreatedAt);

public sealed record PostMessageBody(string Body);

public sealed record ChatLockBody(bool Locked);

public sealed record CirclePostItem(
    Guid Id,
    Guid CircleId,
    Guid AuthorUserId,
    string AuthorName,
    string AuthorRole,
    string Kind,
    string Title,
    string? Body,
    string? LinkUrl,
    string? AttachmentName,
    string? AttachmentMime,
    long? AttachmentSize,
    bool HasAttachment,
    bool IsPinned,
    DateTimeOffset CreatedAt);

public sealed record CreatePostJsonBody(
    string Kind,
    string Title,
    string? Body = null,
    string? LinkUrl = null,
    bool IsPinned = false);

public sealed record CircleHubSummaryResponse(
    Guid CircleId,
    string CircleName,
    string? CircleCode,
    string? TeacherName,
    string? ScheduleText,
    string? Description,
    string CircleType,
    bool IsChildren,
    bool IsActive,
    bool ChatLocked,
    bool InviteEnabled,
    string? InviteCode,
    bool CanModerate,
    bool CanApproveRequests,
    bool CanPostChat,
    int ActiveStudentCount,
    int PendingRequestCount,
    string? LiveRoomCode,
    IReadOnlyList<CirclePostItem> Posts,
    IReadOnlyList<CircleMessageItem> Messages);
