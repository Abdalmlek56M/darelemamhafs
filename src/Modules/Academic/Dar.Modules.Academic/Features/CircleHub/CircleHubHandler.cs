using System.Security.Claims;
using Dar.Common.Domain;
using Npgsql;

namespace Dar.Modules.Academic.Features.CircleHub;

public sealed class CircleHubHandler(NpgsqlDataSource db, CircleAccessGuard guard, IConfiguration configuration)
{
    private string AttachmentRoot =>
        string.IsNullOrWhiteSpace(configuration["Storage:CircleFilesPath"])
            ? Path.Combine(OperatingSystem.IsLinux() ? "/var/lib/dar" : AppContext.BaseDirectory, "circle-files")
            : configuration["Storage:CircleFilesPath"]!;

    public async Task<CircleHubSummaryResponse> GetHubAsync(Guid circleId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.HasAccess)
            throw AppException.Forbidden("مساحة هذه الحلقة متاحة للأعضاء المنضمين وفريق الإشراف فقط.");

        await using var conn = await db.OpenConnectionAsync(ct);

        string circleName, circleType;
        string? circleCode, teacherName, scheduleText, description, inviteCode, liveRoomCode;
        bool isChildren, isActive, chatLocked, inviteEnabled;
        int activeStudentCount, pendingRequestCount;

        await using (var cmd = new NpgsqlCommand("""
            SELECT c.name, c.circle_code, t.full_name, c.schedule_text, c.description,
                   COALESCE(c.circle_type, 'group'), COALESCE(c.is_children, FALSE), c.is_active,
                   COALESCE(c.chat_locked, FALSE), COALESCE(c.invite_enabled, TRUE), c.invite_code,
                   (SELECT COUNT(*)::int FROM circle_enrollments ce WHERE ce.circle_id = c.id AND ce.status = 'active' AND ce.is_trashed = FALSE),
                   (SELECT COUNT(*)::int FROM circle_join_requests jr WHERE jr.circle_id = c.id AND jr.status = 'pending'),
                   (SELECT lr.invite_code FROM livekit_rooms lr WHERE lr.circle_id = c.id AND lr.status = 'open' ORDER BY lr.created_at DESC LIMIT 1)
            FROM circles c
            LEFT JOIN teachers t ON t.id = c.teacher_id
            WHERE c.id = @cid AND c.is_trashed = FALSE;
            """, conn))
        {
            cmd.Parameters.AddWithValue("cid", circleId);
            await using var r = await cmd.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct))
                throw AppException.NotFound("الحلقة غير موجودة.");

            circleName = r.GetString(0);
            circleCode = r.IsDBNull(1) ? null : r.GetString(1);
            teacherName = r.IsDBNull(2) ? null : r.GetString(2);
            scheduleText = r.IsDBNull(3) ? null : r.GetString(3);
            description = r.IsDBNull(4) ? null : r.GetString(4);
            circleType = r.GetString(5);
            isChildren = r.GetBoolean(6);
            isActive = r.GetBoolean(7);
            chatLocked = r.GetBoolean(8);
            inviteEnabled = r.GetBoolean(9);
            inviteCode = r.IsDBNull(10) ? null : r.GetString(10);
            activeStudentCount = r.GetInt32(11);
            pendingRequestCount = r.GetInt32(12);
            liveRoomCode = r.IsDBNull(13) ? null : r.GetString(13);
        }

        var posts = await ReadPostsAsync(conn, circleId, ct);
        var messages = await ReadMessagesAsync(conn, circleId, ct);

        return new CircleHubSummaryResponse(
            circleId,
            circleName,
            circleCode,
            teacherName,
            scheduleText,
            description,
            circleType,
            isChildren,
            isActive,
            chatLocked,
            inviteEnabled,
            (access.CanModerate || access.CanApproveRequests) ? inviteCode : null,
            access.CanModerate,
            access.CanApproveRequests,
            access.CanModerate || !chatLocked,
            activeStudentCount,
            access.CanApproveRequests ? pendingRequestCount : 0,
            liveRoomCode,
            posts,
            messages);
    }

    public async Task<IReadOnlyList<CircleMessageItem>> ListMessagesAsync(Guid circleId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.HasAccess)
            throw AppException.Forbidden("ليس لديك وصول إلى شات هذه الحلقة.");

        await using var conn = await db.OpenConnectionAsync(ct);
        return await ReadMessagesAsync(conn, circleId, ct);
    }

    public async Task<CircleMessageItem> PostMessageAsync(Guid circleId, PostMessageBody request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.HasAccess)
            throw AppException.Forbidden("ليس لديك وصول إلى شات هذه الحلقة.");

        var body = (request.Body ?? "").Trim();
        if (body.Length is < 1 or > 2000)
            throw AppException.Validation("body", "اكتب رسالة (بحد أقصى 2000 حرف).");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using (var lockCmd = new NpgsqlCommand("SELECT COALESCE(chat_locked, FALSE) FROM circles WHERE id = @cid AND is_trashed = FALSE;", conn))
        {
            lockCmd.Parameters.AddWithValue("cid", circleId);
            var locked = (bool)(await lockCmd.ExecuteScalarAsync(ct) ?? false);
            if (locked && !access.CanModerate)
                throw AppException.Forbidden("شات الحلقة مقفول مؤقتًا من المعلم أو الإشراف.");
        }

        var id = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;
        await using (var ins = new NpgsqlCommand("""
            INSERT INTO circle_messages (id, circle_id, author_user_id, author_name, author_role, body, created_at)
            VALUES (@id, @cid, @uid, @name, @role, @body, @now);
            """, conn))
        {
            ins.Parameters.AddWithValue("id", id);
            ins.Parameters.AddWithValue("cid", circleId);
            ins.Parameters.AddWithValue("uid", access.UserId);
            ins.Parameters.AddWithValue("name", access.DisplayName);
            ins.Parameters.AddWithValue("role", access.RoleLabel);
            ins.Parameters.AddWithValue("body", body);
            ins.Parameters.AddWithValue("now", now);
            await ins.ExecuteNonQueryAsync(ct);
        }

        return new CircleMessageItem(id, circleId, access.UserId, access.DisplayName, access.RoleLabel, body, false, now);
    }

    public async Task SetChatLockAsync(Guid circleId, bool locked, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanModerate)
            throw AppException.Forbidden("قفل أو فتح الشات متاح للمعلم والإشراف فقط.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var upd = new NpgsqlCommand("UPDATE circles SET chat_locked = @locked, updated_at = now() WHERE id = @cid AND is_trashed = FALSE;", conn);
        upd.Parameters.AddWithValue("locked", locked);
        upd.Parameters.AddWithValue("cid", circleId);
        await upd.ExecuteNonQueryAsync(ct);
    }

    public async Task TogglePinMessageAsync(Guid circleId, Guid messageId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanModerate)
            throw AppException.Forbidden("تثبيت الرسائل متاح للمعلم والإشراف فقط.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var upd = new NpgsqlCommand("UPDATE circle_messages SET is_pinned = NOT is_pinned WHERE id = @mid AND circle_id = @cid AND is_deleted = FALSE;", conn);
        upd.Parameters.AddWithValue("mid", messageId);
        upd.Parameters.AddWithValue("cid", circleId);
        var affected = await upd.ExecuteNonQueryAsync(ct);
        if (affected == 0) throw AppException.NotFound("الرسالة غير موجودة.");
    }

    public async Task DeleteMessageAsync(Guid circleId, Guid messageId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.HasAccess)
            throw AppException.Forbidden("ليس لديك وصول إلى شات هذه الحلقة.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var upd = new NpgsqlCommand("""
            UPDATE circle_messages
            SET is_deleted = TRUE
            WHERE id = @mid AND circle_id = @cid AND is_deleted = FALSE
              AND (@canMod OR author_user_id = @uid);
            """, conn);
        upd.Parameters.AddWithValue("mid", messageId);
        upd.Parameters.AddWithValue("cid", circleId);
        upd.Parameters.AddWithValue("canMod", access.CanModerate);
        upd.Parameters.AddWithValue("uid", access.UserId);
        var affected = await upd.ExecuteNonQueryAsync(ct);
        if (affected == 0) throw AppException.Forbidden("لا يمكنك حذف هذه الرسالة.");
    }

    public async Task<IReadOnlyList<CirclePostItem>> ListPostsAsync(Guid circleId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.HasAccess)
            throw AppException.Forbidden("ليس لديك وصول إلى محتوى هذه الحلقة.");

        await using var conn = await db.OpenConnectionAsync(ct);
        return await ReadPostsAsync(conn, circleId, ct);
    }

    public async Task<CirclePostItem> CreatePostAsync(
        Guid circleId,
        string kind,
        string title,
        string? body,
        string? linkUrl,
        bool isPinned,
        IFormFile? attachment,
        ClaimsPrincipal principal,
        CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanModerate)
            throw AppException.Forbidden("نشر المحتوى والملفات متاح للمعلم والإشراف والإدارة فقط.");

        var normalizedKind = string.IsNullOrWhiteSpace(kind) ? "announcement" : kind.Trim().ToLowerInvariant();
        if (!CircleAccessGuard.AllowedPostKinds.Contains(normalizedKind))
            throw AppException.Validation("kind", "نوع المنشور غير معتمد.");

        var cleanTitle = (title ?? "").Trim();
        if (cleanTitle.Length is < 2 or > 200)
            throw AppException.Validation("title", "عنوان المنشور مطلوب (من حرفين إلى 200 حرف).");

        var cleanBody = string.IsNullOrWhiteSpace(body) ? null : body.Trim();
        if (cleanBody is { Length: > 6000 })
            throw AppException.Validation("body", "نص المنشور طويل جدًا (الحد الأقصى 6000 حرف).");

        var cleanLink = string.IsNullOrWhiteSpace(linkUrl) ? null : linkUrl.Trim();
        if (!CircleAccessGuard.IsSafeHttpUrl(cleanLink))
            throw AppException.Validation("linkUrl", "الرابط يجب أن يبدأ بـ https:// أو http://.");

        string? attName = null, attMime = null, attRelPath = null;
        long? attSize = null;
        if (attachment is not null && attachment.Length > 0)
        {
            if (attachment.Length > CircleAccessGuard.MaxAttachmentBytes)
                throw AppException.Validation("file", "الحد الأقصى لحجم الملف هو 15 ميجابايت.");

            var safeName = CircleAccessGuard.SanitizeFileName(attachment.FileName);
            var ext = Path.GetExtension(safeName).ToLowerInvariant();
            if (!CircleAccessGuard.AllowedExtensions.Contains(ext))
                throw AppException.Validation("file", "نوع الملف غير مدعوم. الأنواع المسموحة: PDF، صور، صوتيات، وملفات نصية/Word.");

            await using (var peek = attachment.OpenReadStream())
            {
                var header = new byte[16];
                var read = await peek.ReadAsync(header.AsMemory(0, header.Length), ct);
                if (!MatchesMagicBytes(ext, header.AsSpan(0, read)))
                    throw AppException.Validation("file", "محتوى الملف لا يتطابق مع امتداده. تأكد من رفع ملف سليم.");
            }

            var dir = Path.Combine(AttachmentRoot, circleId.ToString("N"));
            Directory.CreateDirectory(dir);
            var storedName = $"{Guid.NewGuid():N}{ext}";
            var fullPath = Path.Combine(dir, storedName);
            await using (var fs = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                await attachment.CopyToAsync(fs, ct);
            }

            attName = safeName;
            attMime = MimeForExtension(ext);
            attSize = attachment.Length;
            attRelPath = Path.Combine(circleId.ToString("N"), storedName);
        }

        var postId = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;
        await using var conn = await db.OpenConnectionAsync(ct);
        await using (var ins = new NpgsqlCommand("""
            INSERT INTO circle_posts (
                id, circle_id, author_user_id, author_name, author_role,
                kind, title, body, link_url,
                attachment_name, attachment_mime, attachment_size, attachment_storage_path,
                is_pinned, created_at
            )
            VALUES (
                @id, @cid, @uid, @name, @role,
                @kind, @title, @body, @link,
                @attName, @attMime, @attSize, @attPath,
                @pinned, @now
            );
            """, conn))
        {
            ins.Parameters.AddWithValue("id", postId);
            ins.Parameters.AddWithValue("cid", circleId);
            ins.Parameters.AddWithValue("uid", access.UserId);
            ins.Parameters.AddWithValue("name", access.DisplayName);
            ins.Parameters.AddWithValue("role", access.RoleLabel);
            ins.Parameters.AddWithValue("kind", normalizedKind);
            ins.Parameters.AddWithValue("title", cleanTitle);
            ins.Parameters.AddWithValue("body", (object?)cleanBody ?? DBNull.Value);
            ins.Parameters.AddWithValue("link", (object?)cleanLink ?? DBNull.Value);
            ins.Parameters.AddWithValue("attName", (object?)attName ?? DBNull.Value);
            ins.Parameters.AddWithValue("attMime", (object?)attMime ?? DBNull.Value);
            ins.Parameters.AddWithValue("attSize", (object?)attSize ?? DBNull.Value);
            ins.Parameters.AddWithValue("attPath", (object?)attRelPath ?? DBNull.Value);
            ins.Parameters.AddWithValue("pinned", isPinned);
            ins.Parameters.AddWithValue("now", now);
            await ins.ExecuteNonQueryAsync(ct);
        }

        return new CirclePostItem(
            postId, circleId, access.UserId, access.DisplayName, access.RoleLabel,
            normalizedKind, cleanTitle, cleanBody, cleanLink,
            attName, attMime, attSize, attRelPath is not null, isPinned, now);
    }

    public async Task DeletePostAsync(Guid circleId, Guid postId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.CanModerate)
            throw AppException.Forbidden("حذف المنشورات متاح للمعلم والإشراف فقط.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var upd = new NpgsqlCommand("UPDATE circle_posts SET is_deleted = TRUE WHERE id = @pid AND circle_id = @cid AND is_deleted = FALSE;", conn);
        upd.Parameters.AddWithValue("pid", postId);
        upd.Parameters.AddWithValue("cid", circleId);
        var affected = await upd.ExecuteNonQueryAsync(ct);
        if (affected == 0) throw AppException.NotFound("المنشور غير موجود.");
    }

    public async Task<(string FullPath, string FileName, string ContentType)> ResolvePostAttachmentAsync(Guid circleId, Guid postId, ClaimsPrincipal principal, CancellationToken ct)
    {
        var access = await guard.ResolveAsync(circleId, principal, ct);
        if (!access.HasAccess)
            throw AppException.Forbidden("تحميل ملفات الحلقة متاح لأعضائها فقط.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT attachment_storage_path, attachment_name, attachment_mime
            FROM circle_posts
            WHERE id = @pid AND circle_id = @cid AND is_deleted = FALSE;
            """, conn);
        cmd.Parameters.AddWithValue("pid", postId);
        cmd.Parameters.AddWithValue("cid", circleId);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct) || r.IsDBNull(0))
            throw AppException.NotFound("الملف غير موجود.");

        var relPath = r.GetString(0);
        var fileName = r.IsDBNull(1) ? "file" : r.GetString(1);
        var mime = r.IsDBNull(2) ? "application/octet-stream" : r.GetString(2);

        var rootFull = Path.GetFullPath(AttachmentRoot);
        var rootPrefix = rootFull.EndsWith(Path.DirectorySeparatorChar) ? rootFull : rootFull + Path.DirectorySeparatorChar;
        var fullPath = Path.GetFullPath(Path.Combine(rootFull, relPath));
        if (!fullPath.StartsWith(rootPrefix, StringComparison.Ordinal) || !File.Exists(fullPath))
            throw AppException.NotFound("الملف غير متاح على الخادم.");

        var safeMime = MimeForExtension(Path.GetExtension(fullPath).ToLowerInvariant());
        return (fullPath, fileName, safeMime);
    }

    private static string MimeForExtension(string ext) => ext switch
    {
        ".pdf" => "application/pdf",
        ".png" => "image/png",
        ".jpg" or ".jpeg" => "image/jpeg",
        ".webp" => "image/webp",
        ".gif" => "image/gif",
        ".mp3" => "audio/mpeg",
        ".m4a" => "audio/mp4",
        ".wav" => "audio/wav",
        ".ogg" => "audio/ogg",
        ".txt" => "text/plain; charset=utf-8",
        ".doc" => "application/msword",
        ".docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        _ => "application/octet-stream",
    };

    private static bool MatchesMagicBytes(string ext, ReadOnlySpan<byte> h)
    {
        if (h.Length < 4) return ext == ".txt";
        return ext switch
        {
            ".pdf" => h[0] == 0x25 && h[1] == 0x50 && h[2] == 0x44 && h[3] == 0x46, // %PDF
            ".png" => h.Length >= 8 && h[0] == 0x89 && h[1] == 0x50 && h[2] == 0x4E && h[3] == 0x47,
            ".jpg" or ".jpeg" => h[0] == 0xFF && h[1] == 0xD8 && h[2] == 0xFF,
            ".gif" => h[0] == 0x47 && h[1] == 0x49 && h[2] == 0x46 && h[3] == 0x38, // GIF8
            ".webp" => h.Length >= 12 && h[0] == 0x52 && h[1] == 0x49 && h[2] == 0x46 && h[3] == 0x46 && h[8] == 0x57 && h[9] == 0x45 && h[10] == 0x42 && h[11] == 0x50,
            ".mp3" => (h[0] == 0x49 && h[1] == 0x44 && h[2] == 0x33) || (h[0] == 0xFF && (h[1] & 0xE0) == 0xE0),
            ".wav" => h.Length >= 12 && h[0] == 0x52 && h[1] == 0x49 && h[2] == 0x46 && h[3] == 0x46 && h[8] == 0x57 && h[9] == 0x41 && h[10] == 0x56 && h[11] == 0x45,
            ".ogg" => h[0] == 0x4F && h[1] == 0x67 && h[2] == 0x67 && h[3] == 0x53, // OggS
            ".m4a" => h.Length >= 8 && h[4] == 0x66 && h[5] == 0x74 && h[6] == 0x79 && h[7] == 0x70, // ftyp
            ".webm" => h[0] == 0x1A && h[1] == 0x45 && h[2] == 0xDF && h[3] == 0xA3, // EBML
            ".docx" => h[0] == 0x50 && h[1] == 0x4B && (h[2] == 0x03 || h[2] == 0x05 || h[2] == 0x07), // ZIP
            ".doc" => h[0] == 0xD0 && h[1] == 0xCF && h[2] == 0x11 && h[3] == 0xE0, // OLE2
            ".txt" => !h.Contains((byte)0x00), // Reject binary NUL bytes disguised as .txt
            _ => false,
        };
    }

    private static async Task<IReadOnlyList<CirclePostItem>> ReadPostsAsync(NpgsqlConnection conn, Guid circleId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("""
            SELECT id, circle_id, author_user_id, author_name, author_role,
                   kind, title, body, link_url,
                   attachment_name, attachment_mime, attachment_size,
                   (attachment_storage_path IS NOT NULL), is_pinned, created_at
            FROM circle_posts
            WHERE circle_id = @cid AND is_deleted = FALSE
            ORDER BY is_pinned DESC, created_at DESC
            LIMIT 80;
            """, conn);
        cmd.Parameters.AddWithValue("cid", circleId);
        var list = new List<CirclePostItem>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new CirclePostItem(
                r.GetGuid(0), r.GetGuid(1), r.GetGuid(2), r.GetString(3), r.GetString(4),
                r.GetString(5), r.GetString(6), r.IsDBNull(7) ? null : r.GetString(7),
                r.IsDBNull(8) ? null : r.GetString(8), r.IsDBNull(9) ? null : r.GetString(9),
                r.IsDBNull(10) ? null : r.GetString(10), r.IsDBNull(11) ? null : r.GetInt64(11),
                r.GetBoolean(12), r.GetBoolean(13), r.GetFieldValue<DateTimeOffset>(14)));
        }
        return list;
    }

    private static async Task<IReadOnlyList<CircleMessageItem>> ReadMessagesAsync(NpgsqlConnection conn, Guid circleId, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("""
            SELECT id, circle_id, author_user_id, author_name, author_role, body, is_pinned, created_at
            FROM (
                SELECT id, circle_id, author_user_id, author_name, author_role, body, is_pinned, created_at
                FROM circle_messages
                WHERE circle_id = @cid AND is_deleted = FALSE
                ORDER BY created_at DESC
                LIMIT 120
            ) recent
            ORDER BY created_at ASC;
            """, conn);
        cmd.Parameters.AddWithValue("cid", circleId);
        var list = new List<CircleMessageItem>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            list.Add(new CircleMessageItem(
                r.GetGuid(0), r.GetGuid(1), r.GetGuid(2), r.GetString(3), r.GetString(4),
                r.GetString(5), r.GetBoolean(6), r.GetFieldValue<DateTimeOffset>(7)));
        }
        return list;
    }
}
