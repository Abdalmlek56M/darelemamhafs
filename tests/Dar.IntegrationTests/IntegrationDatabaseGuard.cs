using System.Text.RegularExpressions;
using Npgsql;

namespace Dar.IntegrationTests;

/// <summary>
/// The integration tests write and delete rows, so they only accept a database on this
/// machine whose name marks it as disposable. Same allow-list variable as tests/lib.
/// </summary>
internal static class IntegrationDatabaseGuard
{
    public const string AllowListEnvName = "DAR_TEST_DB_ALLOWLIST";
    private const string DefaultAllowList = "dar_ci,dar_ci_*,dar_reg_*,dar_test,dar_test_*";
    private static readonly string[] LoopbackHosts = ["127.0.0.1", "localhost", "::1", "[::1]"];

    /// <summary>Returns why the target is refused, or null when it is acceptable.</summary>
    public static string? FindViolation(string connectionString, string? allowList = null)
    {
        var target = new NpgsqlConnectionStringBuilder(connectionString);
        var hosts = (target.Host ?? string.Empty).Split(',', StringSplitOptions.TrimEntries);
        if (!hosts.All(host => LoopbackHosts.Contains(host, StringComparer.OrdinalIgnoreCase)))
            return "the database host is not a loopback address";

        var database = target.Database ?? string.Empty;
        var patterns = (string.IsNullOrWhiteSpace(allowList) ? DefaultAllowList : allowList)
            .Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        return patterns.Any(pattern => Matches(database, pattern))
            ? null
            : $"database \"{database}\" is not on the disposable allow-list ({AllowListEnvName})";
    }

    private static bool Matches(string database, string pattern) =>
        Regex.IsMatch(database, "^" + Regex.Escape(pattern).Replace("\\*", ".*") + "$", RegexOptions.CultureInvariant);
}
