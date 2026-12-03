using System.Diagnostics;
using System.Globalization;
using Npgsql;

namespace Dar.Modules.Auditing.Features.SystemAdmin;

/// <summary>
/// Creates a backup with pg_dump (custom format), same file names, same folder, same scopes and the same system_backups rows as the legacy
/// host. Only the all-scope archive is a complete database backup and gets the manifest next to it.
/// </summary>
public sealed class BackupCreator(NpgsqlDataSource dataSource, BackupRootResolver root, IConfiguration configuration, ILogger<BackupCreator> logger)
{
    public async Task<BackupCreatedResult> CreateAsync(IEnumerable<string> requestedScopes, Guid? actorId, string? actorName, CancellationToken ct)
    {
        var scopes = requestedScopes.Select(x => x.Trim().ToLowerInvariant()).Where(x => x.Length > 0).Distinct().ToArray();
        if (scopes.Length == 0) scopes = ["all"];
        if (scopes.Contains("all", StringComparer.OrdinalIgnoreCase)) scopes = ["all"];
        var allScope = scopes.Length == 1 && scopes[0] == "all";
        if (!allScope && scopes.Any(x => !BackupTables.Knows(x))) throw new ArgumentException("اختر قسمًا صحيحًا للنسخ الاحتياطي.");

        var tables = allScope ? [] : BackupTables.ForScopes(scopes);
        var scopeLabel = allScope ? "all" : string.Join(',', scopes.OrderBy(x => x, StringComparer.Ordinal));
        var timestamp = DateTimeOffset.UtcNow.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture);
        var fileName = $"DarEltahfeez_{scopeLabel.Replace(',', '-')}_{timestamp}.backup";
        var backupRoot = root.Root;
        var filePath = Path.Combine(backupRoot, fileName);
        var id = Guid.NewGuid();
        await using (var insert = dataSource.CreateCommand("INSERT INTO system_backups(id,backup_file_name,backup_path,scope_codes,status,created_by,created_by_name) VALUES(@id,@name,@path,@scope,'running',@actor,@actorName);"))
        {
            insert.Parameters.AddWithValue("id", id); insert.Parameters.AddWithValue("name", fileName); insert.Parameters.AddWithValue("path", filePath);
            insert.Parameters.AddWithValue("scope", scopeLabel); insert.Parameters.AddWithValue("actor", (object?)actorId ?? DBNull.Value);
            insert.Parameters.AddWithValue("actorName", (object?)actorName ?? DBNull.Value);
            await insert.ExecuteNonQueryAsync(ct);
        }

        var archiveCreatedByThisRequest = false;
        var manifestCreatedByThisRequest = false;
        try
        {
            var connection = new NpgsqlConnectionStringBuilder(configuration.GetConnectionString("Default"));
            var (pgDumpPath, pgRestorePath) = PostgresTools();
            if (string.IsNullOrWhiteSpace(connection.Host) || string.IsNullOrWhiteSpace(connection.Username) ||
                string.IsNullOrWhiteSpace(connection.Database) || string.IsNullOrWhiteSpace(connection.Password))
                throw new InvalidOperationException("إعدادات اتصال قاعدة البيانات غير مكتملة؛ لم يتم إنشاء نسخة احتياطية.");

            var start = new ProcessStartInfo
            {
                FileName = pgDumpPath, UseShellExecute = false, RedirectStandardOutput = true,
                RedirectStandardError = true, CreateNoWindow = true, WorkingDirectory = backupRoot
            };
            start.Environment["PGPASSWORD"] = connection.Password;
            start.ArgumentList.Add("--host"); start.ArgumentList.Add(connection.Host);
            start.ArgumentList.Add("--port"); start.ArgumentList.Add(connection.Port.ToString(CultureInfo.InvariantCulture));
            start.ArgumentList.Add("--username"); start.ArgumentList.Add(connection.Username);
            start.ArgumentList.Add("--dbname"); start.ArgumentList.Add(connection.Database);
            start.ArgumentList.Add("--format=custom");
            start.ArgumentList.Add("--no-owner"); start.ArgumentList.Add("--no-privileges");
            if (!allScope)
            {
                start.ArgumentList.Add("--data-only");
                foreach (var table in tables) start.ArgumentList.Add($"--table=public.{table}");
            }

            using var process = new Process { StartInfo = start };
            if (!process.Start()) throw new InvalidOperationException("تعذر تشغيل أداة النسخ الاحتياطي المحلية لـ PostgreSQL.");
            var stderrTask = process.StandardError.ReadToEndAsync(ct);
            await using (var output = new FileStream(filePath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 128 * 1024, useAsync: true))
            {
                // Ownership is set only after CreateNew succeeds: a same-second name collision must never delete an earlier backup.
                archiveCreatedByThisRequest = true;
                await process.StandardOutput.BaseStream.CopyToAsync(output, ct);
            }
            await process.WaitForExitAsync(ct);
            var stderr = await stderrTask;
            if (process.ExitCode != 0) throw new InvalidOperationException(string.IsNullOrWhiteSpace(stderr) ? $"فشل pg_dump برمز {process.ExitCode}." : stderr.Trim());
            var info = new FileInfo(filePath);
            if (info.Length < 128) throw new InvalidOperationException("أنشأ pg_dump ملفًا أصغر من المتوقع؛ لم تُعتمد النسخة الاحتياطية.");
            if (allScope)
            {
                await BackupManifest.WriteAsync(dataSource, filePath, connection.Database, pgRestorePath, ct);
                manifestCreatedByThisRequest = true;
            }

            var completed = DateTimeOffset.UtcNow;
            await using var update = dataSource.CreateCommand("UPDATE system_backups SET status='completed',file_size_bytes=@size,completed_at=@at,error_message=NULL WHERE id=@id;");
            update.Parameters.AddWithValue("size", info.Length); update.Parameters.AddWithValue("at", completed); update.Parameters.AddWithValue("id", id);
            await update.ExecuteNonQueryAsync(ct);
            return new BackupCreatedResult(id, fileName, scopeLabel, info.Length, completed);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Backup {BackupId} failed", id);
            try { if (manifestCreatedByThisRequest && File.Exists(filePath + ".json")) File.Delete(filePath + ".json"); } catch { /* best effort cleanup */ }
            try { if (archiveCreatedByThisRequest && File.Exists(filePath)) File.Delete(filePath); } catch { /* best effort cleanup */ }
            await using var fail = dataSource.CreateCommand("UPDATE system_backups SET status='failed',completed_at=now(),error_message=@error WHERE id=@id;");
            fail.Parameters.AddWithValue("error", "تعذر إكمال النسخة الاحتياطية. راجع لوج السيرفر للتفاصيل."); fail.Parameters.AddWithValue("id", id);
            await fail.ExecuteNonQueryAsync(CancellationToken.None);
            throw;
        }
    }

    private static (string PgDump, string PgRestore) PostgresTools()
    {
        var pgBin = Environment.GetEnvironmentVariable("DAR_POSTGRES_BIN");
        var isWindows = OperatingSystem.IsWindows();
        if (string.IsNullOrWhiteSpace(pgBin) && isWindows)
        {
            var localRuntime = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DarEltahfeez", "Runtime", "PostgreSQL", "17");
            var candidates = new[] { Path.Combine(localRuntime, "bin"), Path.Combine(localRuntime, "pgsql", "bin") };
            pgBin = candidates.FirstOrDefault(path => File.Exists(Path.Combine(path, "pg_dump.exe")));
        }
        var dumpName = isWindows ? "pg_dump.exe" : "pg_dump";
        var restoreName = isWindows ? "pg_restore.exe" : "pg_restore";
        var dump = !string.IsNullOrWhiteSpace(pgBin) ? Path.Combine(pgBin, dumpName) : dumpName;
        if (Path.IsPathRooted(dump) && !File.Exists(dump)) throw new InvalidOperationException("لم يتم العثور على pg_dump المرفق مع محرك قاعدة البيانات المحلي.");
        var restore = !string.IsNullOrWhiteSpace(pgBin) ? Path.Combine(pgBin, restoreName) : restoreName;
        if (Path.IsPathRooted(restore) && !File.Exists(restore)) throw new InvalidOperationException("لم يتم العثور على pg_restore للتحقق من النسخة الاحتياطية الكاملة.");
        return (dump, restore);
    }
}
