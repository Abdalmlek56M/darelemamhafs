using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Security;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Infrastructure;
using Microsoft.AspNetCore.RateLimiting;
using Npgsql;

namespace Dar.Modules.Identity.Features.Register;

public sealed record RegisterRequest(
    string DisplayName,
    string Email,
    string Password,
    string? AccountType = "student",
    string? TurnstileToken = null);

/// <summary>
/// Public self-registration for students and guardians.
/// Strictly enforces roleCode in {"student", "guardian"} with ZERO staff permissions and ZERO automatic student links
/// (prevents privilege escalation and account takeover). Admins later link the account or assign a staff role.
/// </summary>
public sealed class RegisterHandler(
    NpgsqlDataSource db,
    IIdentityRepository repository,
    TurnstileVerifier? turnstile = null)
{
    private static readonly Regex EmailPattern = new(@"^[^@\s]+@[^@\s]+\.[^@\s]+$", RegexOptions.Compiled);
    private static readonly Regex SlugClean = new(@"[^a-z0-9._-]", RegexOptions.Compiled);

    public async Task<UserSessionResponse> HandleAsync(RegisterRequest request, HttpContext httpContext, CancellationToken ct)
    {
        var displayName = (request.DisplayName ?? "").Trim();
        var email = (request.Email ?? "").Trim().ToLowerInvariant();
        var password = request.Password ?? "";
        var accountType = string.Equals(request.AccountType?.Trim(), SystemRoles.Guardian, StringComparison.OrdinalIgnoreCase)
            ? SystemRoles.Guardian
            : SystemRoles.Student;

        if (displayName.Length is < 2 or > 160)
            throw AppException.Validation("displayName", "اكتب الاسم الكامل (من حرفين إلى 160 حرفًا).");
        if (email.Length > 200 || !EmailPattern.IsMatch(email))
            throw AppException.Validation("email", "أدخل بريدًا إلكترونيًا صحيحًا.");
        if (password.Length is < 8 or > 200)
            throw AppException.Validation("password", "كلمة المرور يجب أن تكون 8 أحرف على الأقل.");

        if (turnstile is not null)
        {
            var check = await turnstile.VerifyAsync(request.TurnstileToken, httpContext.Connection.RemoteIpAddress?.ToString(), ct);
            if (check == TurnstileCheck.Rejected)
                throw new AppException("تعذّر التحقق الأمني. أعد تحميل الصفحة وحاول مرة أخرى.", 400);
            if (check == TurnstileCheck.UnavailableRejected)
                throw new AppException("خدمة التحقق الأمني غير متاحة حاليًا. حاول بعد قليل.", 503);
        }

        var existing = await repository.FindByEmailAsync(email, ct);
        if (existing is not null)
            throw new AppException("هذا البريد الإلكتروني مسجّل بالفعل. يمكنك تسجيل الدخول مباشرة.", 409);

        var roleDef = SystemRoles.Find(accountType)!;
        var userId = Guid.NewGuid();
        var username = BuildUniqueUsername(email);
        var hash = PasswordHash.Hash(password);

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        try
        {
            await using (var ins = new NpgsqlCommand("""
                INSERT INTO app_users (id, username, display_name, email, password_hash, role_code, registration_source, is_active, is_locked)
                VALUES (@id, @username, @display, @email, @hash, @role, 'self_password', TRUE, FALSE);
                """, conn, tx))
            {
                ins.Parameters.AddWithValue("id", userId);
                ins.Parameters.AddWithValue("username", username);
                ins.Parameters.AddWithValue("display", displayName);
                ins.Parameters.AddWithValue("email", email);
                ins.Parameters.AddWithValue("hash", hash);
                ins.Parameters.AddWithValue("role", roleDef.Code);
                await ins.ExecuteNonQueryAsync(ct);
            }

            foreach (var perm in roleDef.DefaultPermissions)
            {
                await using var pCmd = new NpgsqlCommand(
                    "INSERT INTO user_permissions (user_id, permission_code) VALUES (@uid, @code) ON CONFLICT DO NOTHING;",
                    conn, tx);
                pCmd.Parameters.AddWithValue("uid", userId);
                pCmd.Parameters.AddWithValue("code", perm);
                await pCmd.ExecuteNonQueryAsync(ct);
            }

            await AuditLogWriter.WriteAsync(conn, tx, userId, displayName, "user.self_register", "app_user", userId,
                afterJson: JsonSerializer.Serialize(new { email, role = roleDef.Code, source = "self_password" }),
                requestPath: "/api/v1/auth/register", httpMethod: "POST", canRestore: false, cancellationToken: ct);

            await tx.CommitAsync(ct);
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await tx.RollbackAsync(ct);
            throw new AppException("هذا البريد الإلكتروني أو اسم المستخدم مسجّل بالفعل.", 409);
        }

        var created = await repository.FindByIdAsync(userId, ct)
                      ?? throw new AppException("تعذّر تحميل الحساب الجديد.", 500);
        await AuthSession.SignInAsync(httpContext, created, persistent: true, ct);
        return AuthSession.FromUser(created);
    }

    internal static string BuildUniqueUsername(string email)
    {
        var local = email.Split('@')[0].ToLowerInvariant();
        var clean = SlugClean.Replace(local, "");
        if (clean.Length < 3) clean = "user";
        if (clean.Length > 40) clean = clean[..40];
        var suffix = Convert.ToHexString(RandomNumberGenerator.GetBytes(3)).ToLowerInvariant();
        return $"{clean}_{suffix}";
    }
}

public static class RegisterEndpoint
{
    public static RouteGroupBuilder MapRegister(this RouteGroupBuilder group)
    {
        group.MapPost("/register", async (
                RegisterRequest request,
                RegisterHandler handler,
                HttpContext httpContext,
                CancellationToken ct) =>
            {
                var session = await handler.HandleAsync(request, httpContext, ct);
                return Results.Created("/api/v1/auth/me", session);
            })
            .AllowAnonymous()
            .RequireRateLimiting("auth")
            .Produces<UserSessionResponse>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status429TooManyRequests)
            .WithName("Register")
            .WithTags("identity");

        return group;
    }
}
