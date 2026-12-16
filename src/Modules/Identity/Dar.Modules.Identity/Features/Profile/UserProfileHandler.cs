using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Modules.Identity.Abstractions;
using Dar.Modules.Identity.Infrastructure;
using Npgsql;

namespace Dar.Modules.Identity.Features.Profile;

public sealed record UserProfileResponse(
    Guid Id,
    string Username,
    string DisplayName,
    string? Email,
    string? FirstName,
    string? MiddleName,
    string? LastName,
    string? Country,
    string? Nationality,
    string? DateOfBirth,
    string? Phone,
    bool IsWhatsappConfirmed,
    string? WhatsappPhone,
    string? TelegramHandle,
    string? NativeLanguage,
    string? MaritalStatus,
    bool ProfileCompleted);

public sealed record UpdateUserProfileRequest(
    string FirstName,
    string MiddleName,
    string LastName,
    string Country,
    string Nationality,
    string DateOfBirth,
    string Phone,
    bool IsWhatsappConfirmed,
    string? WhatsappPhone,
    string? TelegramHandle,
    string NativeLanguage,
    string MaritalStatus);

public sealed class UserProfileHandler(
    NpgsqlDataSource db,
    IIdentityRepository repository)
{
    public async Task<UserProfileResponse> GetAsync(ClaimsPrincipal principal, CancellationToken ct)
    {
        var userId = RequireUserId(principal);
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT id, username, display_name, email,
                   first_name, middle_name, last_name,
                   country, nationality, date_of_birth,
                   phone, is_whatsapp_confirmed, whatsapp_phone,
                   telegram_handle, native_language, marital_status,
                   profile_completed
            FROM app_users
            WHERE id = @id AND is_active = TRUE AND is_locked = FALSE
            LIMIT 1;
            """, conn);
        cmd.Parameters.AddWithValue("id", userId);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct))
            throw AppException.Unauthorized("انتهت الجلسة. سجّل الدخول مرة أخرى.");

        DateOnly? dob = r.IsDBNull(9) ? null : r.GetFieldValue<DateOnly>(9);
        return new UserProfileResponse(
            r.GetGuid(0),
            r.GetString(1),
            r.GetString(2),
            r.IsDBNull(3) ? null : r.GetString(3),
            r.IsDBNull(4) ? null : r.GetString(4),
            r.IsDBNull(5) ? null : r.GetString(5),
            r.IsDBNull(6) ? null : r.GetString(6),
            r.IsDBNull(7) ? null : r.GetString(7),
            r.IsDBNull(8) ? null : r.GetString(8),
            dob?.ToString("yyyy-MM-dd"),
            r.IsDBNull(10) ? null : r.GetString(10),
            !r.IsDBNull(11) && r.GetBoolean(11),
            r.IsDBNull(12) ? null : r.GetString(12),
            r.IsDBNull(13) ? null : r.GetString(13),
            r.IsDBNull(14) ? null : r.GetString(14),
            r.IsDBNull(15) ? null : r.GetString(15),
            !r.IsDBNull(16) && r.GetBoolean(16));
    }

    public async Task<UserSessionResponse> UpdateAsync(
        UpdateUserProfileRequest request,
        ClaimsPrincipal principal,
        HttpContext httpContext,
        CancellationToken ct)
    {
        var userId = RequireUserId(principal);
        var profile = UserProfileValidator.Validate(new UserProfileInput(
            request.FirstName,
            request.MiddleName,
            request.LastName,
            request.Country,
            request.Nationality,
            request.DateOfBirth,
            request.Phone,
            request.IsWhatsappConfirmed,
            request.WhatsappPhone,
            request.TelegramHandle,
            request.NativeLanguage,
            request.MaritalStatus));

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        await using (var upd = new NpgsqlCommand("""
            UPDATE app_users
            SET first_name = @firstName,
                middle_name = @middleName,
                last_name = @lastName,
                display_name = @displayName,
                country = @country,
                nationality = @nationality,
                date_of_birth = @dob,
                phone = @phone,
                is_whatsapp_confirmed = @isWa,
                whatsapp_phone = @waPhone,
                telegram_handle = @telegram,
                native_language = @nativeLang,
                marital_status = @maritalStatus,
                profile_completed = TRUE,
                updated_at = now()
            WHERE id = @id AND is_active = TRUE AND is_locked = FALSE;
            """, conn, tx))
        {
            upd.Parameters.AddWithValue("firstName", profile.FirstName);
            upd.Parameters.AddWithValue("middleName", profile.MiddleName);
            upd.Parameters.AddWithValue("lastName", profile.LastName);
            upd.Parameters.AddWithValue("displayName", profile.DisplayName);
            upd.Parameters.AddWithValue("country", profile.Country);
            upd.Parameters.AddWithValue("nationality", profile.Nationality);
            upd.Parameters.AddWithValue("dob", profile.DateOfBirth);
            upd.Parameters.AddWithValue("phone", profile.Phone);
            upd.Parameters.AddWithValue("isWa", profile.IsWhatsappConfirmed);
            upd.Parameters.AddWithValue("waPhone", profile.WhatsappPhone);
            upd.Parameters.AddWithValue("telegram", (object?)profile.TelegramHandle ?? DBNull.Value);
            upd.Parameters.AddWithValue("nativeLang", profile.NativeLanguage);
            upd.Parameters.AddWithValue("maritalStatus", profile.MaritalStatus);
            upd.Parameters.AddWithValue("id", userId);
            var affected = await upd.ExecuteNonQueryAsync(ct);
            if (affected == 0)
                throw AppException.Unauthorized("انتهت الجلسة. سجّل الدخول مرة أخرى.");
        }

        await StudentRecordProvisioner.EnsureForStudentUserAsync(
            conn, tx, userId, profile, "تسجيل ذاتي عبر المنصة", ct);

        await AuditLogWriter.WriteAsync(
            conn, tx, userId, profile.DisplayName,
            "user.profile.update", "app_user", userId,
            afterJson: JsonSerializer.Serialize(new
            {
                profile.Country,
                profile.Nationality,
                profile.NativeLanguage,
                profile.MaritalStatus,
                hasWhatsapp = !string.IsNullOrWhiteSpace(profile.WhatsappPhone),
                hasTelegram = !string.IsNullOrWhiteSpace(profile.TelegramHandle),
                profileCompleted = true
            }),
            requestPath: "/api/v1/auth/me/profile", httpMethod: "PUT", canRestore: false, cancellationToken: ct);

        await tx.CommitAsync(ct);

        var updated = await repository.FindByIdAsync(userId, ct)
                      ?? throw AppException.Unauthorized("تعذّر تحديث الجلسة.");
        await AuthSession.SignInAsync(httpContext, updated, persistent: true, ct);
        return AuthSession.FromUser(updated);
    }

    private static Guid RequireUserId(ClaimsPrincipal principal)
    {
        var raw = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(raw, out var userId))
            throw AppException.Unauthorized("انتهت الجلسة. سجّل الدخول مرة أخرى.");
        return userId;
    }
}

public static class UserProfileEndpoints
{
    public static RouteGroupBuilder MapUserProfile(this RouteGroupBuilder group)
    {
        group.MapGet("/me/profile", async (
                ClaimsPrincipal principal,
                UserProfileHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.GetAsync(principal, ct)))
            .RequireAuthorization()
            .Produces<UserProfileResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .WithName("GetCurrentUserProfile")
            .WithTags("identity");

        group.MapPut("/me/profile", async (
                UpdateUserProfileRequest request,
                ClaimsPrincipal principal,
                UserProfileHandler handler,
                HttpContext httpContext,
                CancellationToken ct) =>
                Results.Ok(await handler.UpdateAsync(request, principal, httpContext, ct)))
            .RequireAuthorization()
            .Produces<UserSessionResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .WithName("UpdateCurrentUserProfile")
            .WithTags("identity");

        return group;
    }
}
