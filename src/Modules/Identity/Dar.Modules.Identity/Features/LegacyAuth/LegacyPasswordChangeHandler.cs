using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Security;
using Npgsql;

namespace Dar.Modules.Identity.Features.LegacyAuth;

/// <summary>
/// POST /api/auth/change-password: the signed-in account changes its own password. The hash format is the shared
/// pbkdf2-sha256 one; the session version moves so every cookie (this one included) must sign in again.
/// </summary>
public sealed class LegacyPasswordChangeHandler(NpgsqlDataSource db)
{
    public const string Path = "/api/auth/change-password";

    public async Task<IResult> HandleAsync(LegacyChangePasswordRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var userId = LegacySessionCookie.ActorId(principal);
        if (userId == Guid.Empty) return Results.Unauthorized();
        if (string.IsNullOrEmpty(request.CurrentPassword))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["currentPassword"] = ["اكتب كلمة المرور الحالية."] });
        if (string.IsNullOrEmpty(request.NewPassword) || request.NewPassword.Length is < 6 or > 200)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["newPassword"] = ["كلمة المرور الجديدة يجب أن تكون بين 6 و200 حرف."] });

        if (await StoredHashAsync(userId, ct) is not { } stored) return Results.Unauthorized();
        if (!PasswordHash.Verify(request.CurrentPassword, stored))
            return Results.Json(new ApiMessage("كلمة المرور الحالية غير صحيحة."), statusCode: 400);
        if (PasswordHash.Verify(request.NewPassword, stored))
            return Results.Json(new ApiMessage("اختَر كلمة مرور مختلفة عن الحالية."), statusCode: 400);

        if (!await UpdateAsync(userId, request.NewPassword, ct)) return Results.Unauthorized();
        await TryAuditAsync(userId, principal.FindFirstValue("display_name"), ct);
        return Results.Ok(new PasswordChanged(true, true, "تم تغيير كلمة المرور. سجّل الدخول من جديد."));
    }

    private async Task<string?> StoredHashAsync(Guid userId, CancellationToken ct)
    {
        await using var command = db.CreateCommand("SELECT password_hash FROM app_users WHERE id=@id AND is_active=TRUE;");
        command.Parameters.AddWithValue("id", userId);
        return await command.ExecuteScalarAsync(ct) as string;
    }

    private async Task<bool> UpdateAsync(Guid userId, string password, CancellationToken ct)
    {
        await using var update = db.CreateCommand("UPDATE app_users SET password_hash=@hash,session_version=session_version+1,updated_at=now() WHERE id=@id AND is_active=TRUE;");
        update.Parameters.AddWithValue("id", userId);
        update.Parameters.AddWithValue("hash", PasswordHash.Hash(password));
        return await update.ExecuteNonQueryAsync(ct) > 0;
    }

    private async Task TryAuditAsync(Guid userId, string? displayName, CancellationToken ct)
    {
        try
        {
            await AuditLogWriter.WriteAsync(db, userId, displayName, "auth.password.change", "app_users", userId,
                afterJson: JsonSerializer.Serialize(new { passwordChanged = true }), requestPath: Path, httpMethod: "POST", cancellationToken: ct);
        }
        catch { /* the password change has committed; an audit failure must not misreport it */ }
    }
}
