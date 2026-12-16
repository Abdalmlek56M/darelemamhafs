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

public static partial class HifzEndpoints
{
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
        var grade = (AssistantServiceAuth.Str(body, "grade") ?? "").Trim().ToLowerInvariant();
        if (!ValidGrades.Contains(grade)) return Results.BadRequest(new { message = "اختر تقدير التسميع." });
        var logDate = DateOnly.TryParse(AssistantServiceAuth.Str(body, "logDate"), out var dt) ? dt : CairoTime.Today();
        if (!OptionalInteger(body, "ayahFrom", out var ayahFrom)
            || !OptionalInteger(body, "ayahTo", out var ayahTo) || !ValidRange(ayahFrom, ayahTo))
            return Results.BadRequest(new { message = "نطاق الآيات غير صحيح." });
        if (!OptionalInteger(body, "juzNumber", out var juzNumber) || juzNumber is < 1 or > 30)
            return Results.BadRequest(new { message = "رقم الجزء غير صحيح." });
        short? juz = (short?)juzNumber;
        var notes = AssistantServiceAuth.Str(body, "tajweedNotes");
        if (notes is { Length: > 600 }) notes = notes[..600];
        var rawCircle = AssistantServiceAuth.Str(body, "circleId");
        Guid? circleId = Guid.TryParse(rawCircle, out var cid) ? cid : null;
        if (rawCircle is not null && circleId is null)
            return Results.BadRequest(new { message = "معرّف الحلقة غير صالح." });

        var id = Guid.NewGuid();
        await using var conn = await db.OpenConnectionAsync(ct);
        if (!await MatchesEnrollmentAsync(conn, null, studentId, circleId, ct))
            return Results.BadRequest(new { message = "راجع الطالب والحلقة المرتبطة به." });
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
