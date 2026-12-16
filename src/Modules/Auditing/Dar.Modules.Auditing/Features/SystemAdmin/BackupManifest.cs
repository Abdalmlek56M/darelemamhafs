using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Npgsql;

namespace Dar.Modules.Auditing.Features.SystemAdmin;

/// <summary>The full-backup manifest (FileName.json next to the archive): validates the archive with pg_restore --list, then records its SHA-256.</summary>
public static class BackupManifest
{
    public static async Task WriteAsync(NpgsqlDataSource dataSource, string filePath, string databaseName, string pgRestorePath, CancellationToken ct)
    {
        await using var connection = await dataSource.OpenConnectionAsync(ct);
        await using var versionCommand = new NpgsqlCommand("SHOW server_version_num;", connection);
        var versionNumber = Convert.ToInt32(await versionCommand.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
        var postgresMajor = versionNumber / 10000;
        if (postgresMajor < 15 || postgresMajor > 18) throw new InvalidOperationException($"إصدار PostgreSQL ({postgresMajor}) غير مدعوم في اعتماد النسخة الاحتياطية.");

        var validationStart = new ProcessStartInfo
        {
            FileName = pgRestorePath, UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true,
            CreateNoWindow = true, WorkingDirectory = Path.GetDirectoryName(filePath) ?? AppContext.BaseDirectory
        };
        validationStart.ArgumentList.Add("--list");
        validationStart.ArgumentList.Add(filePath);
        using (var validation = new Process { StartInfo = validationStart })
        {
            if (!validation.Start()) throw new InvalidOperationException("تعذر تشغيل pg_restore للتحقق من النسخة الكاملة.");
            var stdoutTask = validation.StandardOutput.ReadToEndAsync(ct);
            var stderrTask = validation.StandardError.ReadToEndAsync(ct);
            await validation.WaitForExitAsync(ct);
            var stdout = await stdoutTask;
            var stderr = await stderrTask;
            if (validation.ExitCode != 0 || string.IsNullOrWhiteSpace(stdout))
                throw new InvalidOperationException(string.IsNullOrWhiteSpace(stderr) ? "فشل pg_restore --list؛ لم يتم اعتماد النسخة الكاملة." : stderr.Trim());
        }

        var file = new FileInfo(filePath);
        await using var stream = File.OpenRead(filePath);
        var sha256 = Convert.ToHexString(await SHA256.HashDataAsync(stream, ct)).ToLowerInvariant();
        var manifest = new
        {
            SchemaVersion = 1, Status = "completed", FileName = file.Name,
            CreatedAtUtc = DateTimeOffset.UtcNow.ToString("o", CultureInfo.InvariantCulture),
            ComputerName = Environment.MachineName, DatabaseName = databaseName, PostgreSqlMajorVersion = postgresMajor,
            ArchiveFormat = "PostgreSQL Custom", Validation = "pg_restore --list passed", FileSizeBytes = file.Length, Sha256 = sha256
        };
        var manifestPath = filePath + ".json";
        var temporaryPath = manifestPath + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            var json = JsonSerializer.Serialize(manifest, new JsonSerializerOptions { WriteIndented = true });
            await File.WriteAllTextAsync(temporaryPath, json, new UTF8Encoding(false), ct);
            File.Move(temporaryPath, manifestPath, overwrite: false);
        }
        finally
        {
            if (File.Exists(temporaryPath)) File.Delete(temporaryPath);
        }
    }
}
