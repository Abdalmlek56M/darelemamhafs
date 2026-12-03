using System.Text;
using System.Text.Json;

namespace Dar.Modules.Auditing.Features.SystemAdmin;

/// <summary>
/// The backup folder, resolved exactly as the legacy host did: Backup:RootPath when set (must be absolute), the Linux default under the
/// application folder, and on Windows the Storage Center folder with its safety rules. A malformed setting fails closed.
/// </summary>
public sealed class BackupRootResolver(IConfiguration configuration)
{
    public string Root
    {
        get
        {
            var configuredRoot = configuration["Backup:RootPath"];
            if (!string.IsNullOrWhiteSpace(configuredRoot))
            {
                if (!Path.IsPathRooted(configuredRoot)) throw new InvalidOperationException("Backup:RootPath must be an absolute path.");
                var configuredFull = Path.GetFullPath(configuredRoot);
                Directory.CreateDirectory(configuredFull);
                return configuredFull;
            }
            if (!OperatingSystem.IsWindows())
            {
                var linuxDefault = Path.Combine(AppContext.BaseDirectory, "Backups");
                Directory.CreateDirectory(linuxDefault);
                return linuxDefault;
            }
            return WindowsRoot();
        }
    }

    private static string WindowsRoot()
    {
        var localRoot = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (string.IsNullOrWhiteSpace(localRoot)) localRoot = AppContext.BaseDirectory;
        var darRoot = Path.GetFullPath(Path.Combine(localRoot, "DarEltahfeez"));
        var defaultFolder = Path.Combine(darRoot, "Backups");
        var configPath = Path.Combine(darRoot, "storage-locations.json");
        var path = defaultFolder;
        if (File.Exists(configPath))
        {
            using var document = JsonDocument.Parse(File.ReadAllText(configPath, Encoding.UTF8));
            var element = document.RootElement;
            if (!element.TryGetProperty("SchemaVersion", out var schema) || schema.GetInt32() != 1 ||
                !element.TryGetProperty("BackupFolder", out var folderValue) || folderValue.ValueKind != JsonValueKind.String)
                throw new InvalidOperationException("إعداد مسار النسخ الاحتياطي غير صالح؛ لم يتم الرجوع إلى المسار الافتراضي.");
            var configured = folderValue.GetString();
            if (string.IsNullOrWhiteSpace(configured) || !Path.IsPathRooted(configured) || configured.StartsWith("\\", StringComparison.Ordinal))
                throw new InvalidOperationException("المسار المخصص للنسخ الاحتياطي غير صالح أو شبكي.");
            path = Path.GetFullPath(configured);
            var driveRoot = Path.GetPathRoot(path);
            var leaf = Path.GetFileName(path.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
            var isDefaultFolder = string.Equals(path.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar),
                defaultFolder.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar), StringComparison.OrdinalIgnoreCase);
            if (string.IsNullOrWhiteSpace(driveRoot) || driveRoot.Length != 3 || driveRoot[1] != ':' ||
                leaf is not ("Backups" or "DarEltahfeez-Backups") ||
                (!isDefaultFolder && (IsSameOrChildPath(path, darRoot) || IsSameOrChildPath(darRoot, path))))
                throw new InvalidOperationException("المسار المخصص للنسخ الاحتياطي لا يطابق قواعد Storage Center الآمنة.");
        }
        Directory.CreateDirectory(path);
        return path;
    }

    private static bool IsSameOrChildPath(string candidate, string parent)
    {
        var c = Path.GetFullPath(candidate).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var p = Path.GetFullPath(parent).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        return string.Equals(c, p, StringComparison.OrdinalIgnoreCase) ||
               c.StartsWith(p + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
               c.StartsWith(p + Path.AltDirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
    }
}
