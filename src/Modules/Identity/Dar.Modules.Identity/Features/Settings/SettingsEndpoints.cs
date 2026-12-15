using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Media;
using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Identity.Features.Settings;

/// <summary>
/// The school identity and media routes on the same URLs, JSON, statuses and Arabic messages as the legacy API: the public branding,
/// the settings screen (settings.manage), the signed-in account's avatar and the media maintenance pair (status and backfill).
/// </summary>
public static class SettingsEndpoints
{
    public static IEndpointRouteBuilder MapSettings(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/branding", (SettingsReader reader, CancellationToken ct) => reader.BrandingAsync(ct))
            .AllowAnonymous().Produces<BrandingResponse>(StatusCodes.Status200OK).WithName("GetBranding").WithTags("identity");

        app.MapGet("/api/admin/settings", async (SettingsReader reader, CancellationToken ct) =>
                await reader.AdminAsync(ct) is { } row ? Results.Ok(row) : Results.Problem("إعدادات الدار غير مهيأة."))
            .RequireAuthorization("settings.manage")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<AdminSettingsResponse>(StatusCodes.Status200OK).ProducesProblem(StatusCodes.Status500InternalServerError)
            .WithName("GetAdminSettings").WithTags("identity");

        app.MapPut("/api/admin/settings", (AdminSettingsWriteRequest request, ClaimsPrincipal principal, SettingsHandler handler, CancellationToken ct) => handler.SaveAsync(request, principal, ct))
            .RequireAuthorization("settings.manage")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<SettingsSaved>(StatusCodes.Status200OK).ProducesValidationProblem().WithName("SaveAdminSettings").WithTags("identity");

        app.MapGet("/api/auth/profile/avatar", (ClaimsPrincipal principal, AvatarHandler handler, CancellationToken ct) => handler.GetAsync(principal, ct))
            .RequireAuthorization().Produces(StatusCodes.Status200OK, null, "image/png", "image/jpeg", "image/webp").Produces(StatusCodes.Status204NoContent)
            .Produces(StatusCodes.Status404NotFound).WithName("GetOwnAvatar").WithTags("identity");

        app.MapPut("/api/auth/profile/avatar", (ProfileAvatarRequest request, ClaimsPrincipal principal, AvatarHandler handler, CancellationToken ct) => handler.SaveAsync(request, principal, ct))
            .RequireAuthorization().Produces<AvatarSaved>(StatusCodes.Status200OK).ProducesValidationProblem()
            .Produces<ApiMessage>(StatusCodes.Status400BadRequest).Produces(StatusCodes.Status404NotFound).WithName("SaveOwnAvatar").WithTags("identity");

        var media = app.MapGroup("/api/admin/media")
            .RequireAuthorization("settings.manage")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .WithTags("identity");
        media.MapGet("/status", MediaStatusAsync).Produces<MediaStatus>(StatusCodes.Status200OK).WithName("GetMediaStatus");
        media.MapPost("/backfill", async (bool? dryRun, MediaBackfillService backfill, CancellationToken ct) => Results.Ok(await backfill.RunAsync(dryRun == true, ct)))
            .Produces<MediaBackfillResult>(StatusCodes.Status200OK).WithName("RunMediaBackfill");
        return app;
    }

    private static async Task<IResult> MediaStatusAsync(IMediaFileStore store, MediaBackfillService backfill, NpgsqlDataSource db, CancellationToken ct)
    {
        var pending = await backfill.CountPendingAsync(ct);
        var fileBacked = new MediaCounts(
            await CountAsync(db, "SELECT count(*) FROM payments WHERE receipt_file_path IS NOT NULL;", ct),
            await CountAsync(db, "SELECT count(*) FROM app_users WHERE avatar_file_path IS NOT NULL;", ct),
            await CountAsync(db, "SELECT count(*) FROM school_settings WHERE logo_file_path IS NOT NULL;", ct));
        return Results.Ok(new MediaStatus(store.RootPath, fileBacked, new MediaCounts(pending.Receipts, pending.Avatars, pending.Logos)));
    }

    private static async Task<int> CountAsync(NpgsqlDataSource db, string sql, CancellationToken ct)
    {
        await using var command = db.CreateCommand(sql);
        return Convert.ToInt32(await command.ExecuteScalarAsync(ct) ?? 0, System.Globalization.CultureInfo.InvariantCulture);
    }
}
