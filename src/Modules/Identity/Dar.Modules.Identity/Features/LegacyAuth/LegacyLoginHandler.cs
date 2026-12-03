using System.Globalization;
using System.Security.Cryptography;
using Dar.Common.Domain;
using Dar.Common.Security;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Domain;
using Dar.Modules.Identity.Infrastructure;

namespace Dar.Modules.Identity.Features.LegacyAuth;

/// <summary>
/// POST /api/auth/login with the legacy behaviour: the lock table is read before anything account specific, Turnstile
/// is checked before the password and never counts as a failure, unknown / disabled / locked / OTP-only accounts pay
/// the same PBKDF2 cost and share one answer (bare 401), and five failures start the progressive lock.
/// </summary>
public sealed class LegacyLoginHandler(IIdentityRepository repository, TurnstileVerifier turnstile, LegacyLoginAudit audit)
{
    // Random per process: no plaintext can be submitted that verifies against it.
    private static readonly string DummyPasswordHash = PasswordHash.Hash(
        $"{Guid.NewGuid():N}-{Convert.ToHexString(RandomNumberGenerator.GetBytes(32))}");

    public async Task<IResult> HandleAsync(LegacyLoginRequest request, HttpContext http, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrEmpty(request.Password))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["credentials"] = ["اكتب اسم المستخدم وكلمة المرور."] });

        var username = request.Username.Trim().ToLowerInvariant();
        var user = await repository.FindForLegacyLoginAsync(username, ct);
        if (await repository.GetLoginLockedUntilAsync(username, ct) is { } until && until > DateTimeOffset.UtcNow)
            return await LockedAsync(http, user, request.Username, (int)Math.Ceiling((until - DateTimeOffset.UtcNow).TotalSeconds), ct);

        if (await CaptchaFailureAsync(request, http, ct) is { } captcha) return captcha;

        var usable = user is { IsActive: true, IsLocked: false, HasPassword: true };
        var passwordOk = PasswordHash.Verify(request.Password, usable ? user!.PasswordHash! : DummyPasswordHash);
        return usable && passwordOk
            ? await SucceedAsync(user!, username, request, http, ct)
            : await FailAsync(user, username, request.Username, http, ct);
    }

    private async Task<IResult?> CaptchaFailureAsync(LegacyLoginRequest request, HttpContext http, CancellationToken ct) =>
        await turnstile.VerifyAsync(request.TurnstileToken, http.Connection.RemoteIpAddress?.ToString(), ct) switch
        {
            TurnstileCheck.Rejected => Results.Json(new ApiMessage("تعذّر التحقق الأمني. أعد تحميل الصفحة وحاول مرة أخرى."), statusCode: 400),
            TurnstileCheck.UnavailableRejected => Results.Json(new ApiMessage("خدمة التحقق الأمني غير متاحة حاليًا. حاول بعد قليل."), statusCode: 503),
            _ => null,
        };

    private async Task<IResult> FailAsync(AuthUser? user, string username, string submitted, HttpContext http, CancellationToken ct)
    {
        var (_, lockedUntil) = await repository.RegisterLoginFailureAsync(username, ct);
        try { await repository.CleanupLoginAttemptsAsync(ct); } catch { /* cleanup must never break sign-in */ }
        if (lockedUntil is { } until && until > DateTimeOffset.UtcNow)
            return await LockedAsync(http, user, submitted, RetryAfter(until), ct);
        await audit.TryWriteAsync(user?.Id, user?.DisplayName, "auth.login.failed", submitted, ct);
        return Results.Unauthorized();
    }

    private async Task<IResult> SucceedAsync(AuthUser user, string username, LegacyLoginRequest request, HttpContext http, CancellationToken ct)
    {
        // Completing the login is serialized with the lock row: a lock written meanwhile must not be cleared by success.
        var (allowed, lockedUntil) = await repository.TryCompleteLoginAsync(username, ct);
        if (!allowed)
            return await LockedAsync(http, user, request.Username, lockedUntil is { } until ? RetryAfter(until) : 1, ct);
        await LegacySessionCookie.SignInAsync(http, user.Id, user.Username, user.DisplayName, user.SessionVersion, request.RememberMe);
        await audit.TryWriteAsync(user.Id, user.DisplayName, "auth.login", user.Username, ct);
        return Results.Ok(new LegacySession(user.Id, user.Username, user.DisplayName, user.Permissions));
    }

    private async Task<IResult> LockedAsync(HttpContext http, AuthUser? user, string submitted, int retryAfter, CancellationToken ct)
    {
        http.Response.Headers.RetryAfter = retryAfter.ToString(CultureInfo.InvariantCulture);
        await audit.TryWriteAsync(user?.Id, user?.DisplayName, "auth.login.locked", submitted, ct);
        return Results.Json(new ApiMessage(LoginLockoutPolicy.LockedMessage(retryAfter)), statusCode: 429);
    }

    private static int RetryAfter(DateTimeOffset until) => Math.Max(1, (int)Math.Ceiling((until - DateTimeOffset.UtcNow).TotalSeconds));
}
