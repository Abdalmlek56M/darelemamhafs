using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Domain;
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
        // Check existing account directly (including inactive/locked rows) to prevent 23505 crashes and pre-account takeover.
        Guid? existingId = null;
        bool existingActive = true, existingLocked = false, existingVerified = false, matchedBySubject = false;
        string? existingEmail = null, existingPasswordHash = null;
        await using (var checkConn = await db.OpenConnectionAsync(cancellationToken))
        await using (var checkCmd = new NpgsqlCommand("""
            SELECT id, email, is_active, is_locked, (email_verified_at IS NOT NULL), password_hash, (google_subject = @sub)
            FROM app_users
            WHERE google_subject = @sub OR lower(email) = @email
            ORDER BY (google_subject = @sub) DESC
            LIMIT 1;
            """, checkConn))
        {
            checkCmd.Parameters.AddWithValue("sub", payload.Subject);
            checkCmd.Parameters.AddWithValue("email", email);
            await using var r = await checkCmd.ExecuteReaderAsync(cancellationToken);
            if (await r.ReadAsync(cancellationToken))
            {
                existingId = r.GetGuid(0);
                existingEmail = r.IsDBNull(1) ? null : r.GetString(1);
                existingActive = r.GetBoolean(2);
                existingLocked = r.GetBoolean(3);
                existingVerified = r.GetBoolean(4);
                existingPasswordHash = r.IsDBNull(5) ? null : r.GetString(5);
                matchedBySubject = !r.IsDBNull(6) && r.GetBoolean(6);
            }
        }

        AuthUser? user = null;
        if (existingId is null)
        {
            var accountType = string.Equals(request.AccountType?.Trim(), SystemRoles.Guardian, StringComparison.OrdinalIgnoreCase)
                ? SystemRoles.Guardian
                : SystemRoles.Student;
            var roleDef = SystemRoles.Find(accountType)!;
            var userId = Guid.NewGuid();
            var displayName = string.IsNullOrWhiteSpace(payload.Name) ? email.Split('@')[0] : payload.Name.Trim();
            if (displayName.Length > 160) displayName = displayName[..160];
            var givenName = string.IsNullOrWhiteSpace(payload.GivenName) ? null : payload.GivenName.Trim();
            if (givenName is { Length: > 80 }) givenName = givenName[..80];
            var familyName = string.IsNullOrWhiteSpace(payload.FamilyName) ? null : payload.FamilyName.Trim();
            if (familyName is { Length: > 80 }) familyName = familyName[..80];
            var username = RegisterHandler.BuildUniqueUsername(email);

            try
            {
                await using var conn = await db.OpenConnectionAsync(cancellationToken);
                await using var tx = await conn.BeginTransactionAsync(cancellationToken);
                await using (var ins = new NpgsqlCommand("""
                    INSERT INTO app_users (
                        id, username, display_name, first_name, last_name, email, email_verified_at,
                        google_subject, password_hash, role_code, registration_source, profile_completed, is_active, is_locked
                    )
                    VALUES (
                        @id, @username, @display, @firstName, @lastName, @email, now(),
                        @sub, 'google-only', @role, 'self_google', FALSE, TRUE, FALSE
                    );
                    """, conn, tx))
                {
                    ins.Parameters.AddWithValue("id", userId);
                    ins.Parameters.AddWithValue("username", username);
                    ins.Parameters.AddWithValue("display", displayName);
                    ins.Parameters.AddWithValue("firstName", (object?)givenName ?? DBNull.Value);
                    ins.Parameters.AddWithValue("lastName", (object?)familyName ?? DBNull.Value);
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
                user = await repository.FindByIdAsync(userId, cancellationToken);
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                user = await repository.FindByGoogleSubjectAsync(payload.Subject, cancellationToken);
            }
            if (user is null)
                throw new AppException("تعذّر إنشاء الحساب عبر Google.", 500);
        }
        else
        {
            if (existingEmail is not null &&
                !string.Equals(existingEmail, email, StringComparison.OrdinalIgnoreCase))
            {
                throw AppException.Unauthorized("بريد Google لا يطابق بريد الحساب.");
            }
            if (!existingActive || existingLocked)
                throw AppException.Unauthorized("هذا الحساب موقوف أو مقفول. تواصل مع إدارة الدار.");

            // Mitigate Pre-Account Takeover: if an unverified password account was pre-registered with this Gmail,
            // clear the unverified password and revoke all prior sessions before linking the verified Google owner.
            if (!matchedBySubject && !existingVerified && !string.Equals(existingPasswordHash, "google-only", StringComparison.Ordinal))
            {
                await using var conn = await db.OpenConnectionAsync(cancellationToken);
                await using var tx = await conn.BeginTransactionAsync(cancellationToken);
                await using (var upd = new NpgsqlCommand("""
                    UPDATE app_users
                    SET google_subject = @sub,
                        email_verified_at = now(),
                        password_hash = 'google-only',
                        session_version = session_version + 1,
                        updated_at = now()
                    WHERE id = @id AND is_active = TRUE AND is_locked = FALSE;
                    """, conn, tx))
                {
                    upd.Parameters.AddWithValue("sub", payload.Subject);
                    upd.Parameters.AddWithValue("id", existingId.Value);
                    await upd.ExecuteNonQueryAsync(cancellationToken);
                }
                await AuditLogWriter.WriteAsync(conn, tx, existingId.Value, email, "user.google.claim_unverified", "app_user", existingId.Value,
                    afterJson: JsonSerializer.Serialize(new { email, clearedUnverifiedPassword = true }),
                    requestPath: "/api/v1/auth/google", httpMethod: "POST", canRestore: false, cancellationToken: cancellationToken);
                await tx.CommitAsync(cancellationToken);
            }
            else
            {
                await repository.LinkGoogleSubjectAsync(existingId.Value, payload.Subject, existingId.Value, cancellationToken);
            }

            user = await repository.FindByIdAsync(existingId.Value, cancellationToken)
                   ?? throw AppException.Unauthorized("هذا الحساب موقوف أو مقفول. تواصل مع إدارة الدار.");
        }

        await AuthSession.SignInAsync(httpContext, user, persistent: true, cancellationToken);
        return AuthSession.FromUser(user);
    }
}
