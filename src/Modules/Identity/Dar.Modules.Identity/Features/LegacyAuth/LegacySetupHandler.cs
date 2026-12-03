using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Security;
using Npgsql;

namespace Dar.Modules.Identity.Features.LegacyAuth;

/// <summary>
/// GET /api/setup/status and POST /api/setup/admin: the first administrator. Remote callers need the configured
/// one-time token (Auth:SetupToken); without a token only the local machine may set up. One advisory lock makes
/// "first" true even when two requests race.
/// </summary>
public sealed class LegacySetupHandler(NpgsqlDataSource db, IConfiguration configuration)
{
    public const string SchoolName = "دار الإمام حفص للقرآن والتجويد";
    private const long SetupLockKey = 73190422;

    public async Task<SetupStatus> StatusAsync(CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("SELECT EXISTS(SELECT 1 FROM app_users);");
        return new SetupStatus(!(bool)(await cmd.ExecuteScalarAsync(ct) ?? false), SchoolName);
    }

    public async Task<IResult> CreateAsync(InitialAdminRequest request, HttpContext http, CancellationToken ct)
    {
        if (Refusal(http) is { } refused) return refused;
        if (Errors(request) is { } errors) return Results.ValidationProblem(errors);

        var username = request.Username.Trim().ToLowerInvariant();
        var displayName = request.DisplayName.Trim();
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        try
        {
            await Run(connection, transaction, $"SELECT pg_advisory_xact_lock({SetupLockKey});", ct);
            if (await AnyUserAsync(connection, transaction, ct))
                return Results.Json(new ApiMessage("تم إعداد حساب المدير بالفعل. سجّل الدخول بدلًا من إنشاء حساب أول."), statusCode: 409);
            var id = await InsertAdminAsync(connection, transaction, username, displayName, request.Password, ct);
            await AuditLogWriter.WriteAsync(connection, transaction, id, null, "setup.initial_admin", "app_user", id,
                detailsJson: JsonSerializer.Serialize(new { username }), cancellationToken: ct);
            await transaction.CommitAsync(ct);
            await LegacySessionCookie.SignInAsync(http, id, username, displayName, sessionVersion: 0, rememberMe: true);
            return Results.Ok(new LegacySession(id, username, displayName, PermissionCodes.All.Select(p => p.Code).ToArray()));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await transaction.RollbackAsync(ct);
            return Results.Json(new ApiMessage("اسم المستخدم مستخدم بالفعل."), statusCode: 409);
        }
    }

    private IResult? Refusal(HttpContext http)
    {
        var token = configuration["Auth:SetupToken"];
        if (!string.IsNullOrWhiteSpace(token))
            return FixedTimeEquals(http.Request.Headers["X-Setup-Token"].ToString(), token)
                ? null
                : Results.Json(new ApiMessage("رمز إعداد الخادم غير صحيح."), statusCode: 403);
        return http.Connection.RemoteIpAddress is { } ip && !IPAddress.IsLoopback(ip)
            ? Results.Json(new ApiMessage("إعداد الخادم الأول متاح من الجهاز المحلي فقط. اضبط Auth:SetupToken للسماح بالإعداد عن بُعد."), statusCode: 403)
            : null;
    }

    private static Dictionary<string, string[]>? Errors(InitialAdminRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Username) || request.Username.Trim().Length is < 3 or > 100)
            errors["username"] = ["اسم المستخدم يجب أن يكون بين 3 و100 حرف."];
        if (string.IsNullOrWhiteSpace(request.DisplayName) || request.DisplayName.Trim().Length > 160)
            errors["displayName"] = ["اسم العرض مطلوب وبحد أقصى 160 حرفًا."];
        if (string.IsNullOrEmpty(request.Password) || request.Password.Length is < 6 or > 200)
            errors["password"] = ["كلمة المرور يجب ألا تقل عن 6 حرفًا وألا تتجاوز 200 حرف."];
        return errors.Count == 0 ? null : errors;
    }

    private static async Task<bool> AnyUserAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, CancellationToken ct)
    {
        await using var exists = new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM app_users);", connection, transaction);
        return (bool)(await exists.ExecuteScalarAsync(ct) ?? false);
    }

    private static async Task<Guid> InsertAdminAsync(NpgsqlConnection connection, NpgsqlTransaction transaction,
        string username, string displayName, string password, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        await using (var insert = new NpgsqlCommand("INSERT INTO app_users(id, username, display_name, password_hash, is_active) VALUES (@id, @username, @display, @hash, TRUE);", connection, transaction))
        {
            insert.Parameters.AddWithValue("id", id);
            insert.Parameters.AddWithValue("username", username);
            insert.Parameters.AddWithValue("display", displayName);
            insert.Parameters.AddWithValue("hash", PasswordHash.Hash(password));
            await insert.ExecuteNonQueryAsync(ct);
        }
        foreach (var permission in PermissionCodes.All)
        {
            await using var grant = new NpgsqlCommand("INSERT INTO user_permissions(user_id, permission_code) VALUES (@id, @permission);", connection, transaction);
            grant.Parameters.AddWithValue("id", id);
            grant.Parameters.AddWithValue("permission", permission.Code);
            await grant.ExecuteNonQueryAsync(ct);
        }
        return id;
    }

    private static async Task Run(NpgsqlConnection connection, NpgsqlTransaction transaction, string sql, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection, transaction);
        await command.ExecuteNonQueryAsync(ct);
    }

    private static bool FixedTimeEquals(string provided, string expected)
    {
        var a = Encoding.UTF8.GetBytes(provided);
        var b = Encoding.UTF8.GetBytes(expected);
        return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
    }
}
