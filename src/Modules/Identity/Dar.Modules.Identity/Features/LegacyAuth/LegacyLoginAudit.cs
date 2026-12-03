using System.Text.Json;
using Dar.Common.Audit;
using Npgsql;

namespace Dar.Modules.Identity.Features.LegacyAuth;

/// <summary>The audit rows of the password login (auth.login, auth.login.failed, auth.login.locked). A failed write never fails the sign-in.</summary>
public sealed class LegacyLoginAudit(NpgsqlDataSource db)
{
    public const string Path = "/api/auth/login";

    public async Task TryWriteAsync(Guid? actorId, string? actorName, string action, string? username, CancellationToken ct)
    {
        try
        {
            await AuditLogWriter.WriteAsync(db, actorId, actorName, action, "app_user", null,
                detailsJson: JsonSerializer.Serialize(new { username = username?.Trim().ToLowerInvariant() }),
                requestPath: Path, httpMethod: "POST", cancellationToken: ct);
        }
        catch
        {
            // Login must not fail because the audit write failed; the request log still records it.
        }
    }
}
