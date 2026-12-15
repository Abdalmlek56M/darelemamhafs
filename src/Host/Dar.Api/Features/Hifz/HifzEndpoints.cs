using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Dar.Api.Features.Assistant;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Npgsql;
using NpgsqlTypes;

namespace Dar.Api.Features.Hifz;

public sealed record CreateHifzLogRequest(
    Guid StudentId,
    Guid? CircleId,
    string? LogDate,
    string EntryType,
    string SurahName,
    int? AyahFrom,
    int? AyahTo,
    short? JuzNumber,
    string? Grade,
    string? TajweedNotes);

public sealed record IssueCertificateRequest(
    Guid StudentId,
    Guid? CircleId,
    string Title,
    string AchievementDetail,
    string? IssuedOn);

/// <summary>
/// Quran Hifz / Muraja'ah progress tracking and verifiable Academy completion certificates.
/// Strictly enforces RBAC + AccessScope (or teacher circle ownership / explicit student-guardian link).
/// </summary>
public static class HifzEndpoints
{
    private static readonly HashSet<string> ValidTypes = new(StringComparer.Ordinal) { "hifz", "murajaah", "tilawah", "tajweed" };
    private static readonly HashSet<string> ValidGrades = new(StringComparer.Ordinal) { "excellent", "very_good", "good", "needs_review" };

    public static IEndpointRouteBuilder MapHifzEndpoints(this IEndpointRouteBuilder app)
    {
        var grp = app.MapGroup("/api/v1/hifz").WithTags("hifz");
        grp.MapGet("/student/{studentId:guid}", GetStudentProgressAsync).RequireAuthorization().WithName("GetStudentHifzProgress");
        grp.MapPost("/logs", CreateLogAsync).RequireAuthorization().WithName("CreateHifzLog");
        grp.MapDelete("/logs/{id:guid}", DeleteLogAsync).RequireAuthorization().WithName("DeleteHifzLog");
        grp.MapPost("/certificates", IssueCertificateAsync).RequireAuthorization().WithName("IssueStudentCertificate");
        grp.MapGet("/verify/{code}", VerifyCertificateAsync).AllowAnonymous().RequireRateLimiting("assistant").WithName("VerifyStudentCertificate");
        var svc = app.MapGroup("/api/v1/assistant/service").AllowAnonymous().RequireRateLimiting("assistant-service").WithTags("assistant-service");
        svc.MapPost("/hifz-read", ServiceReadHifzAsync);
        svc.MapPost("/hifz-log", ServiceCreateHifzLogAsync);
        return app;
    }

    private static async Task<bool> CanViewStudentAsync(NpgsqlConnection conn, ClaimsPrincipal user, Guid studentId, CancellationToken ct)
    {
        if (user.HasClaim("permission", "users.manage")) return true;
        if (user.HasClaim("permission", "students.read") || user.HasClaim("permission", "supervisor.students.read"))
        {
            var scope = await ScopeLoader.LoadAsync(conn, user, ct);
            if (scope.All) return true;
            await using var cmd = new NpgsqlCommand("""
                SELECT EXISTS(
                    SELECT 1 FROM circle_enrollments ce
                    WHERE ce.student_id = @sid AND ce.is_trashed = FALSE AND ce.circle_id = ANY(@cids)
                );
                """, conn);
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            cmd.Parameters.Add("cids", NpgsqlDbType.Array | NpgsqlDbType.Uuid).Value = scope.CircleIds.ToArray();
            return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
        }
        if (Guid.TryParse(user.FindFirstValue("teacher_id"), out var teacherId))
        {
            await using var cmd = new NpgsqlCommand("""
                SELECT EXISTS(
                    SELECT 1 FROM circle_enrollments ce
                    JOIN circles c ON c.id = ce.circle_id
                    WHERE ce.student_id = @sid AND ce.is_trashed = FALSE AND c.is_trashed = FALSE AND c.teacher_id = @tid
                );
                """, conn);
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            cmd.Parameters.Add("tid", NpgsqlDbType.Uuid).Value = teacherId;
            return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
        }
        if (Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            await using var cmd = new NpgsqlCommand("""
                SELECT EXISTS(
                    SELECT 1 FROM app_users WHERE id = @uid AND student_id = @sid
                    UNION ALL
                    SELECT 1 FROM guardian_students WHERE user_id = @uid AND student_id = @sid
                );
                """, conn);
            cmd.Parameters.Add("uid", NpgsqlDbType.Uuid).Value = userId;
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
        }
        return false;
    }

    private static async Task<bool> CanWriteStudentAsync(NpgsqlConnection conn, ClaimsPrincipal user, Guid studentId, CancellationToken ct)
    {
        if (user.HasClaim("permission", "users.manage")) return true;
        if (user.HasClaim("permission", "students.edit") || user.HasClaim("permission", "supervisor.students.notes") || user.HasClaim("permission", "attendance.edit"))
            return await CanViewStudentAsync(conn, user, studentId, ct);
        if (user.HasClaim("permission", "teacher.attendance") || user.HasClaim("permission", "teacher.notes.write"))
            return await CanViewStudentAsync(conn, user, studentId, ct);
        return false;
    }

    private static async Task<IResult> GetStudentProgressAsync(Guid studentId, ClaimsPrincipal user, NpgsqlDataSource db, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        if (!await CanViewStudentAsync(conn, user, studentId, ct))
            return Results.Forbid();

        var logs = new List<object>();
        await using (var cmd = new NpgsqlCommand("""
            SELECT l.id, to_char(l.log_date, 'YYYY-MM-DD'), l.entry_type, l.surah_name,
                   l.ayah_from, l.ayah_to, l.juz_number, l.grade, l.tajweed_notes,
                   c.name AS circle_name, u.display_name AS recorded_by_name
            FROM student_hifz_logs l
            LEFT JOIN circles c ON c.id = l.circle_id
            LEFT JOIN app_users u ON u.id = l.recorded_by
            WHERE l.student_id = @sid AND l.is_trashed = FALSE
            ORDER BY l.log_date DESC, l.created_at DESC
            LIMIT 100;
            """, conn))
        {
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
            {
                logs.Add(new
                {
                    id = r.GetGuid(0),
                    logDate = r.GetString(1),
                    entryType = r.GetString(2),
                    surahName = r.GetString(3),
                    ayahFrom = r.IsDBNull(4) ? (int?)null : r.GetInt32(4),
                    ayahTo = r.IsDBNull(5) ? (int?)null : r.GetInt32(5),
                    juzNumber = r.IsDBNull(6) ? (short?)null : r.GetInt16(6),
                    grade = r.GetString(7),
                    tajweedNotes = r.IsDBNull(8) ? null : r.GetString(8),
                    circleName = r.IsDBNull(9) ? null : r.GetString(9),
                    recordedBy = r.IsDBNull(10) ? null : r.GetString(10),
                });
            }
        }

        var certs = new List<object>();
        await using (var ccmd = new NpgsqlCommand("""
            SELECT sc.id, sc.verification_code, sc.title, sc.achievement_detail,
                   to_char(sc.issued_on, 'YYYY-MM-DD'), c.name
            FROM student_certificates sc
            LEFT JOIN circles c ON c.id = sc.circle_id
            WHERE sc.student_id = @sid
            ORDER BY sc.issued_on DESC, sc.created_at DESC
            LIMIT 50;
            """, conn))
        {
            ccmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await using var cr = await ccmd.ExecuteReaderAsync(ct);
            while (await cr.ReadAsync(ct))
            {
                certs.Add(new
                {
                    id = cr.GetGuid(0),
                    verificationCode = cr.GetString(1),
                    title = cr.GetString(2),
                    achievementDetail = cr.GetString(3),
                    issuedOn = cr.GetString(4),
                    circleName = cr.IsDBNull(5) ? null : cr.GetString(5),
                });
            }
        }

        long totalLogs = 0, excellentCount = 0, distinctJuz = 0;
        await using (var scmd = new NpgsqlCommand("""
            SELECT COUNT(*), COUNT(*) FILTER (WHERE grade = 'excellent'), COUNT(DISTINCT juz_number) FILTER (WHERE juz_number IS NOT NULL)
            FROM student_hifz_logs
            WHERE student_id = @sid AND is_trashed = FALSE;
            """, conn))
        {
            scmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await using var sr = await scmd.ExecuteReaderAsync(ct);
            if (await sr.ReadAsync(ct))
            {
                totalLogs = sr.GetInt64(0);
                excellentCount = sr.GetInt64(1);
                distinctJuz = sr.GetInt64(2);
            }
        }

        return Results.Ok(new
        {
            studentId,
            summary = new { totalLogs, excellentCount, distinctJuz, certificateCount = certs.Count },
            logs,
            certificates = certs,
        });
    }

    private static async Task<IResult> CreateLogAsync(CreateHifzLogRequest req, ClaimsPrincipal user, NpgsqlDataSource db, CancellationToken ct)
    {
        var type = (req.EntryType ?? "").Trim().ToLowerInvariant();
        if (!ValidTypes.Contains(type))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["entryType"] = ["نوع التسميع غير صحيح (حفظ، مراجعة، تلاوة، تجويد)."] });
        var surah = (req.SurahName ?? "").Trim();
        if (surah.Length < 2 || surah.Length > 80)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["surahName"] = ["اكتب اسم السورة (2 إلى 80 حرفًا)."] });
        var grade = string.IsNullOrWhiteSpace(req.Grade) ? "very_good" : req.Grade.Trim().ToLowerInvariant();
        if (!ValidGrades.Contains(grade))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["grade"] = ["التقدير غير صحيح."] });
        if (req.AyahFrom is <= 0 || (req.AyahTo is not null && (req.AyahFrom is null || req.AyahTo < req.AyahFrom)))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["ayahFrom"] = ["نطاق الآيات غير صحيح."] });
        if (req.JuzNumber is < 1 or > 30)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["juzNumber"] = ["رقم الجزء يجب أن يكون بين 1 و30."] });

        var logDate = DateOnly.TryParse(req.LogDate, out var parsed) ? parsed : CairoTime.Today();
        var notes = string.IsNullOrWhiteSpace(req.TajweedNotes) ? null : req.TajweedNotes.Trim()[..Math.Min(req.TajweedNotes.Trim().Length, 600)];

        await using var conn = await db.OpenConnectionAsync(ct);
        if (!await CanWriteStudentAsync(conn, user, req.StudentId, ct))
            return Results.Forbid();

        var actorId = AuditActor.IdOf(user);
        var id = Guid.NewGuid();
        await using var tx = await conn.BeginTransactionAsync(ct);
        await using (var cmd = new NpgsqlCommand("""
            INSERT INTO student_hifz_logs (id, student_id, circle_id, recorded_by, log_date, entry_type, surah_name, ayah_from, ayah_to, juz_number, grade, tajweed_notes)
            VALUES (@id, @sid, @cid, @by, @dt, @type, @surah, @af, @at, @juz, @grade, @notes);
            """, conn, tx))
        {
            cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = req.StudentId;
            cmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = req.CircleId.HasValue ? req.CircleId.Value : DBNull.Value;
            cmd.Parameters.Add("by", NpgsqlDbType.Uuid).Value = actorId.HasValue ? actorId.Value : DBNull.Value;
            cmd.Parameters.Add("dt", NpgsqlDbType.Date).Value = logDate;
            cmd.Parameters.Add("type", NpgsqlDbType.Varchar).Value = type;
            cmd.Parameters.Add("surah", NpgsqlDbType.Varchar).Value = surah;
            cmd.Parameters.Add("af", NpgsqlDbType.Integer).Value = req.AyahFrom.HasValue ? req.AyahFrom.Value : DBNull.Value;
            cmd.Parameters.Add("at", NpgsqlDbType.Integer).Value = req.AyahTo.HasValue ? req.AyahTo.Value : DBNull.Value;
            cmd.Parameters.Add("juz", NpgsqlDbType.Smallint).Value = req.JuzNumber.HasValue ? req.JuzNumber.Value : DBNull.Value;
            cmd.Parameters.Add("grade", NpgsqlDbType.Varchar).Value = grade;
            cmd.Parameters.Add("notes", NpgsqlDbType.Text).Value = (object?)notes ?? DBNull.Value;
            await cmd.ExecuteNonQueryAsync(ct);
        }
        await AuditLogWriter.WriteAsync(conn, tx, actorId, user.FindFirstValue("display_name"), "hifz.log.create", "student_hifz_log", id,
            afterJson: JsonSerializer.Serialize(new { req.StudentId, logDate = logDate.ToString("yyyy-MM-dd"), type, surah, req.JuzNumber, grade }),
            requestPath: "/api/v1/hifz/logs", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        await tx.CommitAsync(ct);

        return Results.Created($"/api/v1/hifz/logs/{id}", new { id, studentId = req.StudentId, logDate = logDate.ToString("yyyy-MM-dd"), entryType = type, surahName = surah, grade });
    }

    private static async Task<IResult> DeleteLogAsync(Guid id, ClaimsPrincipal user, NpgsqlDataSource db, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        Guid studentId;
        await using (var find = new NpgsqlCommand("SELECT student_id FROM student_hifz_logs WHERE id = @id AND is_trashed = FALSE;", conn))
        {
            find.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
            var raw = await find.ExecuteScalarAsync(ct);
            if (raw is not Guid sid) return Results.NotFound();
            studentId = sid;
        }
        if (!await CanWriteStudentAsync(conn, user, studentId, ct)) return Results.Forbid();

        await using var tx = await conn.BeginTransactionAsync(ct);
        await using (var del = new NpgsqlCommand("UPDATE student_hifz_logs SET is_trashed = TRUE WHERE id = @id;", conn, tx))
        {
            del.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
            await del.ExecuteNonQueryAsync(ct);
        }
        await AuditLogWriter.WriteAsync(conn, tx, AuditActor.IdOf(user), user.FindFirstValue("display_name"), "hifz.log.delete", "student_hifz_log", id,
            requestPath: $"/api/v1/hifz/logs/{id}", httpMethod: "DELETE", canRestore: false, cancellationToken: ct);
        await tx.CommitAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> IssueCertificateAsync(IssueCertificateRequest req, ClaimsPrincipal user, NpgsqlDataSource db, CancellationToken ct)
    {
        if (!user.HasClaim("permission", "users.manage") && !user.HasClaim("permission", "students.edit") && !user.HasClaim("permission", "supervisor.students.edit"))
            return Results.Forbid();
        var title = (req.Title ?? "").Trim();
        var detail = (req.AchievementDetail ?? "").Trim();
        if (title.Length < 4 || title.Length > 160 || detail.Length < 4 || detail.Length > 600)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["title"] = ["أدخل عنوان الشهادة وتفاصيل الإنجاز بشكل واضح."] });

        await using var conn = await db.OpenConnectionAsync(ct);
        if (!await CanViewStudentAsync(conn, user, req.StudentId, ct)) return Results.Forbid();

        var issuedOn = DateOnly.TryParse(req.IssuedOn, out var parsed) ? parsed : CairoTime.Today();
        var code = $"HAFS-{issuedOn.Year}-{Convert.ToHexString(RandomNumberGenerator.GetBytes(3))}";
        var id = Guid.NewGuid();
        var actorId = AuditActor.IdOf(user);

        await using var tx = await conn.BeginTransactionAsync(ct);
        await using (var cmd = new NpgsqlCommand("""
            INSERT INTO student_certificates (id, student_id, circle_id, verification_code, title, achievement_detail, issued_on, issued_by)
            VALUES (@id, @sid, @cid, @code, @title, @detail, @on, @by);
            """, conn, tx))
        {
            cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = req.StudentId;
            cmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = req.CircleId.HasValue ? req.CircleId.Value : DBNull.Value;
            cmd.Parameters.Add("code", NpgsqlDbType.Varchar).Value = code;
            cmd.Parameters.Add("title", NpgsqlDbType.Varchar).Value = title;
            cmd.Parameters.Add("detail", NpgsqlDbType.Text).Value = detail;
            cmd.Parameters.Add("on", NpgsqlDbType.Date).Value = issuedOn;
            cmd.Parameters.Add("by", NpgsqlDbType.Uuid).Value = actorId.HasValue ? actorId.Value : DBNull.Value;
            await cmd.ExecuteNonQueryAsync(ct);
        }
        await AuditLogWriter.WriteAsync(conn, tx, actorId, user.FindFirstValue("display_name"), "hifz.certificate.issue", "student_certificate", id,
            afterJson: JsonSerializer.Serialize(new { req.StudentId, code, title, issuedOn = issuedOn.ToString("yyyy-MM-dd") }),
            requestPath: "/api/v1/hifz/certificates", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        await tx.CommitAsync(ct);

        return Results.Created($"/api/v1/hifz/verify/{code}", new { id, verificationCode = code, title, achievementDetail = detail, issuedOn = issuedOn.ToString("yyyy-MM-dd") });
    }

    private static async Task<IResult> VerifyCertificateAsync(string code, NpgsqlDataSource db, CancellationToken ct)
    {
        var clean = (code ?? "").Trim().ToUpperInvariant();
        if (clean.Length < 6 || clean.Length > 24) return Results.NotFound(new { valid = false });

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var cmd = new NpgsqlCommand("""
            SELECT sc.verification_code, sc.title, sc.achievement_detail, to_char(sc.issued_on, 'YYYY-MM-DD'),
                   s.full_name, c.name
            FROM student_certificates sc
            JOIN students s ON s.id = sc.student_id
            LEFT JOIN circles c ON c.id = sc.circle_id
            WHERE sc.verification_code = @code
            LIMIT 1;
            """, conn);
        cmd.Parameters.Add("code", NpgsqlDbType.Varchar).Value = clean;
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return Results.NotFound(new { valid = false });

        return Results.Ok(new
        {
            valid = true,
            academy = "دار الإمام حفص للقرآن الكريم والتجويد",
            verificationCode = r.GetString(0),
            title = r.GetString(1),
            achievementDetail = r.GetString(2),
            issuedOn = r.GetString(3),
            studentName = r.GetString(4),
            circleName = r.IsDBNull(5) ? null : r.GetString(5),
        });
    }

    private static async Task<IResult> ServiceReadHifzAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/hifz-read", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "studentId"), out var studentId)) return Results.BadRequest(new { message = "معرّف الطالب غير صالح." });
        await using var conn = await db.OpenConnectionAsync(ct);
        var logs = new List<object>();
        await using (var cmd = new NpgsqlCommand("""
            SELECT id, to_char(log_date, 'YYYY-MM-DD'), entry_type, surah_name, ayah_from, ayah_to, juz_number, grade, tajweed_notes
            FROM student_hifz_logs
            WHERE student_id = @sid AND is_trashed = FALSE
            ORDER BY log_date DESC, created_at DESC
            LIMIT 25;
            """, conn))
        {
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct))
                logs.Add(new { id = r.GetGuid(0), logDate = r.GetString(1), entryType = r.GetString(2), surahName = r.GetString(3), ayahFrom = r.IsDBNull(4) ? (int?)null : r.GetInt32(4), ayahTo = r.IsDBNull(5) ? (int?)null : r.GetInt32(5), juzNumber = r.IsDBNull(6) ? (short?)null : r.GetInt16(6), grade = r.GetString(7), tajweedNotes = r.IsDBNull(8) ? null : r.GetString(8) });
        }
        return Results.Ok(new { studentId, items = logs });
    }

    private static async Task<IResult> ServiceCreateHifzLogAsync(HttpContext http, IConfiguration config, NpgsqlDataSource db, CancellationToken ct)
    {
        var (ok, body, err) = await AssistantServiceAuth.VerifySignedAsync(http, config, "/api/v1/assistant/service/hifz-log", ct);
        if (!ok) return err!;
        if (!Guid.TryParse(AssistantServiceAuth.Str(body, "studentId"), out var studentId)) return Results.BadRequest(new { message = "معرّف الطالب غير صالح." });
        var type = (AssistantServiceAuth.Str(body, "entryType") ?? "hifz").Trim().ToLowerInvariant();
        if (!ValidTypes.Contains(type)) return Results.BadRequest(new { message = "نوع التسميع غير صحيح." });
        var surah = (AssistantServiceAuth.Str(body, "surahName") ?? "").Trim();
        if (surah.Length < 2 || surah.Length > 80) return Results.BadRequest(new { message = "اسم السورة مطلوب." });
        var grade = (AssistantServiceAuth.Str(body, "grade") ?? "very_good").Trim().ToLowerInvariant();
        if (!ValidGrades.Contains(grade)) grade = "very_good";
        var logDate = DateOnly.TryParse(AssistantServiceAuth.Str(body, "logDate"), out var dt) ? dt : CairoTime.Today();
        int? ayahFrom = body.TryGetProperty("ayahFrom", out var af) && af.ValueKind == JsonValueKind.Number && af.TryGetInt32(out var afv) && afv > 0 ? afv : null;
        int? ayahTo = body.TryGetProperty("ayahTo", out var at) && at.ValueKind == JsonValueKind.Number && at.TryGetInt32(out var atv) && atv > 0 ? atv : null;
        if (ayahTo is not null && (ayahFrom is null || ayahTo < ayahFrom)) return Results.BadRequest(new { message = "نطاق الآيات غير صحيح." });
        short? juz = body.TryGetProperty("juzNumber", out var jz) && jz.ValueKind == JsonValueKind.Number && jz.TryGetInt16(out var jv) && jv is >= 1 and <= 30 ? jv : null;
        var notes = AssistantServiceAuth.Str(body, "tajweedNotes");
        if (notes is { Length: > 600 }) notes = notes[..600];
        Guid? circleId = Guid.TryParse(AssistantServiceAuth.Str(body, "circleId"), out var cid) ? cid : null;

        var id = Guid.NewGuid();
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        await using (var cmd = new NpgsqlCommand("""
            INSERT INTO student_hifz_logs (id, student_id, circle_id, log_date, entry_type, surah_name, ayah_from, ayah_to, juz_number, grade, tajweed_notes)
            VALUES (@id, @sid, @cid, @dt, @type, @surah, @af, @at, @juz, @grade, @notes);
            """, conn, tx))
        {
            cmd.Parameters.Add("id", NpgsqlDbType.Uuid).Value = id;
            cmd.Parameters.Add("sid", NpgsqlDbType.Uuid).Value = studentId;
            cmd.Parameters.Add("cid", NpgsqlDbType.Uuid).Value = circleId.HasValue ? circleId.Value : DBNull.Value;
            cmd.Parameters.Add("dt", NpgsqlDbType.Date).Value = logDate;
            cmd.Parameters.Add("type", NpgsqlDbType.Varchar).Value = type;
            cmd.Parameters.Add("surah", NpgsqlDbType.Varchar).Value = surah;
            cmd.Parameters.Add("af", NpgsqlDbType.Integer).Value = ayahFrom.HasValue ? ayahFrom.Value : DBNull.Value;
            cmd.Parameters.Add("at", NpgsqlDbType.Integer).Value = ayahTo.HasValue ? ayahTo.Value : DBNull.Value;
            cmd.Parameters.Add("juz", NpgsqlDbType.Smallint).Value = juz.HasValue ? juz.Value : DBNull.Value;
            cmd.Parameters.Add("grade", NpgsqlDbType.Varchar).Value = grade;
            cmd.Parameters.Add("notes", NpgsqlDbType.Text).Value = (object?)notes ?? DBNull.Value;
            await cmd.ExecuteNonQueryAsync(ct);
        }
        await AuditLogWriter.WriteAsync(conn, tx, null, "مساعد الدار", "hifz.log.create", "student_hifz_log", id,
            afterJson: JsonSerializer.Serialize(new { studentId, logDate = logDate.ToString("yyyy-MM-dd"), type, surah, juz, grade }),
            requestPath: "/api/v1/assistant/service/hifz-log", httpMethod: "POST", canRestore: false, cancellationToken: ct);
        await tx.CommitAsync(ct);
        return Results.Ok(new { ok = true, id, studentId, logDate = logDate.ToString("yyyy-MM-dd"), entryType = type, surahName = surah, grade });
    }
}
