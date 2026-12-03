using Dar.Modules.Identity.Domain;

namespace Dar.Modules.Identity.Abstractions;

public interface IIdentityRepository
{
    Task<AuthUser?> FindByEmailAsync(string email, CancellationToken ct);
    Task<AuthUser?> FindByUsernameAsync(string username, CancellationToken ct);
    Task<AuthUser?> FindByUsernameForLoginAsync(string username, CancellationToken ct);
    /// <summary>The account for the legacy password login: any state (disabled and locked accounts included), matched on the lower-cased username.</summary>
    Task<AuthUser?> FindForLegacyLoginAsync(string normalizedUsername, CancellationToken ct);
    /// <summary>Ends every cookie of the account (session_version + 1), the logout-everywhere rule.</summary>
    Task RevokeSessionsAsync(Guid userId, CancellationToken ct);
    Task<DateTimeOffset?> GetLoginLockedUntilAsync(string username, CancellationToken ct);
    Task<(int FailedAttempts, DateTimeOffset? LoginLockedUntil)> RegisterLoginFailureAsync(string username, CancellationToken ct);
    Task<(bool Allowed, DateTimeOffset? LoginLockedUntil)> TryCompleteLoginAsync(string username, CancellationToken ct);
    Task CleanupLoginAttemptsAsync(CancellationToken ct);
    Task<AuthUser?> FindByGoogleSubjectAsync(string subject, CancellationToken ct);
    Task<AuthUser?> FindByIdAsync(Guid id, CancellationToken ct);

    Task<IReadOnlyList<string>> GetPermissionCodesAsync(Guid userId, CancellationToken ct);
    Task<bool> EmailExistsAsync(string email, Guid? excludeUserId, CancellationToken ct);
    Task<bool> UpdateEmailAsync(Guid userId, string email, Guid actorId, CancellationToken ct);
    Task UpdatePasswordAsync(Guid userId, string passwordHash, CancellationToken ct);
    Task LinkGoogleSubjectAsync(Guid userId, string subject, Guid actorId, CancellationToken ct);

    Task CreateOtpAsync(string email, string codeHash, DateTimeOffset expiresAt, int maxAttempts, string? ip, CancellationToken ct);
    Task<bool> IsOtpRequestThrottledAsync(string email, CancellationToken ct);
    Task<OtpRecord?> GetLatestOtpAsync(string email, CancellationToken ct);
    Task ConsumeOtpAsync(Guid otpId, CancellationToken ct);
    Task<bool> TryConsumeOtpAsync(Guid otpId, CancellationToken ct);
    /// <summary>Counts one guess atomically; false when the code is used, expired or out of attempts.</summary>
    Task<bool> TryReserveOtpAttemptAsync(Guid otpId, CancellationToken ct);
}
