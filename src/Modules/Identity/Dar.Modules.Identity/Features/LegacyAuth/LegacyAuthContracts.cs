namespace Dar.Modules.Identity.Features.LegacyAuth;

/// <summary>Body of POST /api/auth/login. Property names are the legacy JSON the SPA already sends.</summary>
public sealed record LegacyLoginRequest(string Username, string Password, bool RememberMe = false, string? TurnstileToken = null);

/// <summary>Body of POST /api/setup/admin (the one-time first administrator).</summary>
public sealed record InitialAdminRequest(string Username, string DisplayName, string Password);

/// <summary>Body of POST /api/auth/change-password (the signed-in account's own password).</summary>
public sealed record LegacyChangePasswordRequest(string CurrentPassword, string NewPassword);

/// <summary>The signed-in account as the SPA reads it (login, setup and GET /api/auth/me).</summary>
public sealed record LegacySession(Guid Id, string Username, string DisplayName, string[] PermissionCodes);

public sealed record SetupStatus(bool NeedsInitialAdmin, string SchoolName);

public sealed record LegacyAuthConfig(bool Enabled, string? SiteKey);

public sealed record PasswordChanged(bool Changed, bool Reauthenticate, string Message);

public sealed record LoggedOut(bool Success);
