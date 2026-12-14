using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Features.Register;
using Dar.Modules.Identity.Infrastructure;
using Google.Apis.Auth;
using Npgsql;

namespace Dar.Modules.Identity.Features.GoogleSignIn;

public sealed record GoogleSignInRequest(string IdToken, string? AccountType = "student");

public sealed class GoogleSignInHandler(
    IIdentityRepository repository,
    NpgsqlDataSource db,
    IConfiguration configuration,
    ILogger<GoogleSignInHandler> logger)
{
    public async Task<UserSessionResponse> HandleAsync(
        GoogleSignInRequest request,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        var clientId = configuration["Auth:Google:ClientId"];
        if (string.IsNullOrWhiteSpace(clientId))
            throw new AppException("تسجيل الدخول بـ Google غير مهيأ.", 503);
        if (string.IsNullOrWhiteSpace(request.IdToken))
            throw AppException.Validation("idToken", "رمز Google مطلوب.");

        GoogleJsonWebSignature.Payload payload;
        try
        {
            payload = await GoogleJsonWebSignature.ValidateAsync(
                request.IdToken,
                new GoogleJsonWebSignature.ValidationSettings { Audience = [clientId] });
        }
        catch (InvalidJwtException exception)
        {
            logger.LogWarning(exception, "Invalid Google ID token.");
            throw AppException.Unauthorized("رمز Google غير صالح.");
        }

        if (!payload.EmailVerified || string.IsNullOrWhiteSpace(payload.Email))
            throw AppException.Unauthorized("بريد Google غير موثّق.");

        var email = payload.Email.Trim().ToLowerInvariant();
        var user = await repository.FindByGoogleSubjectAsync(payload.Subject, cancellationToken)
                   ?? await repository.FindByEmailAsync(email, cancellationToken);

        if (user is null)
        {
            var accountType = string.Equals(request.AccountType?.Trim(), SystemRoles.Guardian, StringComparison.OrdinalIgnoreCase)
                ? SystemRoles.Guardian
                : SystemRoles.Student;
            var roleDef = SystemRoles.Find(accountType)!;
            var userId = Guid.NewGuid();
            var displayName = string.IsNullOrWhiteSpace(payload.Name) ? email.Split('@')[0] : payload.Name.Trim();
            if (displayName.Length > 160) displayName = displayName[..160];
            var username = RegisterHandler.BuildUniqueUsername(email);

            await using var conn = await db.OpenConnectionAsync(cancellationToken);
            await using var tx = await conn.BeginTransactionAsync(cancellationToken);
            await using (var ins = new NpgsqlCommand("""
                INSERT INTO app_users (id, username, display_name, email, email_verified_at, google_subject, password_hash, role_code, registration_source, is_active, is_locked)
                VALUES (@id, @username, @display, @email, now(), @sub, 'google-only', @role, 'self_google', TRUE, FALSE);
                """, conn, tx))
            {
                ins.Parameters.AddWithValue("id", userId);
                ins.Parameters.AddWithValue("username", username);
                ins.Parameters.AddWithValue("display", displayName);
                ins.Parameters.AddWithValue("email", email);
                ins.Parameters.AddWithValue("sub", payload.Subject);
                ins.Parameters.AddWithValue("role", roleDef.Code);
                await ins.ExecuteNonQueryAsync(cancellationToken);
            }

            foreach (var perm in roleDef.DefaultPermissions)
            {
                await using var pCmd = new NpgsqlCommand(
                    "INSERT INTO user_permissions (user_id, permission_code) VALUES (@uid, @code) ON CONFLICT DO NOTHING;",
                    conn, tx);
                pCmd.Parameters.AddWithValue("uid", userId);
                pCmd.Parameters.AddWithValue("code", perm);
                await pCmd.ExecuteNonQueryAsync(cancellationToken);
            }

            await AuditLogWriter.WriteAsync(conn, tx, userId, displayName, "user.google.register", "app_user", userId,
                afterJson: JsonSerializer.Serialize(new { email, role = roleDef.Code, source = "self_google" }),
                requestPath: "/api/v1/auth/google", httpMethod: "POST", canRestore: false, cancellationToken: cancellationToken);

            await tx.CommitAsync(cancellationToken);
            user = await repository.FindByIdAsync(userId, cancellationToken)
                   ?? throw new AppException("تعذّر إنشاء الحساب عبر Google.", 500);
        }
        else
        {
            if (user.Email is not null &&
                !string.Equals(user.Email, email, StringComparison.OrdinalIgnoreCase))
            {
                throw AppException.Unauthorized("بريد Google لا يطابق بريد الحساب.");
            }
            if (!user.IsActive || user.IsLocked)
                throw AppException.Unauthorized("هذا الحساب موقوف أو مقفول. تواصل مع إدارة الدار.");

            await repository.LinkGoogleSubjectAsync(user.Id, payload.Subject, user.Id, cancellationToken);
        }

        await AuthSession.SignInAsync(httpContext, user, persistent: true, cancellationToken);
        return AuthSession.FromUser(user);
    }
}
