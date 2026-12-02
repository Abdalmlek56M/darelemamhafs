using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Enrollments;
using Dar.Common.Permissions;
using Dar.Modules.Secretariat.Contracts;
using Dar.Modules.Secretariat.Domain;
using Dar.Modules.Secretariat.Persistence;
using Npgsql;

namespace Dar.Modules.Secretariat.Features.StudentWrites;

/// <summary>
/// PATCH /api/students/{id}/status. A withdrawal ends every open enrollment on the effective date and writes its
/// status event; an archive needs no open enrollment. Same checks, order, statuses and messages as the legacy API.
/// </summary>
public sealed class StudentStatusHandler(NpgsqlDataSource db, StudentReadRepository reads)
{
    public async Task<IResult> ChangeAsync(Guid id, StudentStatusRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!StudentRules.Statuses.Contains(request.Status, StringComparer.Ordinal))
            return Problem("status", "اختر حالة صحيحة للطالب.");
        var today = DateOnly.FromDateTime(DateTime.Today);
        var effectiveOn = request.EffectiveOn ?? today;
        if (effectiveOn > today) return Problem("effectiveOn", "تاريخ تغيير الحالة لا يمكن أن يكون في المستقبل.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        try
        {
            var joinedOn = await LockJoinedOnAsync(conn, tx, id, ct);
            if (joinedOn is null) return Results.NotFound();
            if (effectiveOn < joinedOn) return Problem("effectiveOn", "تاريخ تغيير حالة الطالب لا يمكن أن يسبق تاريخ تسجيله في الدار.");
            if (request.Status == "archived" && await HasOpenEnrollmentAsync(conn, tx, id, ct))
                return Results.Conflict(new { message = "لا يمكن أرشفة الطالب قبل إنهاء جميع الالتحاقات النشطة أو المتوقفة مؤقتًا." });

            var ended = 0;
            if (request.Status == "withdrawn")
            {
                var (refusal, count) = await EndOpenEnrollmentsAsync(conn, tx, id, effectiveOn, principal, ct);
                if (refusal is not null) return refusal;
                ended = count;
            }
            await SetStatusAsync(conn, tx, id, request.Status, ct);
            await AuditLogWriter.WriteAsync(conn, tx, StudentSaveHandler.ActorOf(principal), null, "student.status.change", "student", id,
                detailsJson: JsonSerializer.Serialize(new { status = request.Status, effectiveOn, endedEnrollments = ended }),
                cancellationToken: ct);
            await tx.CommitAsync(ct);
            return Results.Ok(await reads.FindAsync(id, FinanceAccess.CanRead(principal), ct));
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static IResult Problem(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    private static async Task<DateOnly?> LockJoinedOnAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("SELECT joined_on FROM students WHERE id=@id AND is_trashed=FALSE FOR UPDATE;", conn, tx);
        cmd.Parameters.AddWithValue("id", id);
        return await cmd.ExecuteScalarAsync(ct) is DateOnly joinedOn ? joinedOn : null;
    }

    private static async Task<bool> HasOpenEnrollmentAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM circle_enrollments WHERE student_id=@id AND is_trashed=FALSE AND status IN ('active','paused'));", conn, tx);
        cmd.Parameters.AddWithValue("id", id);
        return (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
    }

    private static async Task<(IResult? Refusal, int Ended)> EndOpenEnrollmentsAsync(
        NpgsqlConnection conn, NpgsqlTransaction tx, Guid studentId, DateOnly effectiveOn, ClaimsPrincipal principal, CancellationToken ct)
    {
        var open = await LockOpenEnrollmentsAsync(conn, tx, studentId, ct);
        if (open.Any(item => effectiveOn < item.StartsOn))
            return (Problem("effectiveOn", "تاريخ الانسحاب أقدم من بداية أحد الالتحاقات النشطة. أنهِ الالتحاق المستقبلي منفصلًا أو اختر تاريخًا مناسبًا."), 0);
        var actor = StudentSaveHandler.ActorOf(principal);
        foreach (var enrollment in open)
        {
            await EnrollmentStatusEvents.EnsureBaselineAsync(conn, tx, enrollment.Id, enrollment.StartsOn, enrollment.Status, actor, ct);
            var latest = await EnrollmentStatusEvents.LatestDateAsync(conn, tx, enrollment.Id, ct);
            if (latest.HasValue && effectiveOn < latest.Value)
                return (Problem("effectiveOn", "تاريخ الانسحاب يسبق آخر تغيير حالة في أحد الالتحاقات. اختر تاريخًا مساويًا أو أحدث."), 0);
            await EndAsync(conn, tx, enrollment.Id, effectiveOn, ct);
            await EnrollmentStatusEvents.InsertAsync(conn, tx, enrollment.Id, "enrollment.end", "ended", effectiveOn, "إنهاء جميع الالتحاقات بسبب الانسحاب النهائي من الدار.", actor, ct);
        }
        return (null, open.Count);
    }

    private static async Task<List<(Guid Id, DateOnly StartsOn, string Status)>> LockOpenEnrollmentsAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid studentId, CancellationToken ct)
    {
        var open = new List<(Guid, DateOnly, string)>();
        await using var cmd = new NpgsqlCommand("SELECT id,starts_on,status FROM circle_enrollments WHERE student_id=@id AND is_trashed=FALSE AND status IN ('active','paused') ORDER BY starts_on,id FOR UPDATE;", conn, tx);
        cmd.Parameters.AddWithValue("id", studentId);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) open.Add((reader.GetGuid(0), reader.GetFieldValue<DateOnly>(1), reader.GetString(2)));
        return open;
    }

    private static async Task EndAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, DateOnly endsOn, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("UPDATE circle_enrollments SET status='ended',ends_on=@ends WHERE id=@id AND status IN ('active','paused');", conn, tx);
        cmd.Parameters.AddWithValue("id", enrollmentId);
        cmd.Parameters.AddWithValue("ends", endsOn);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static async Task SetStatusAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, string status, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("UPDATE students SET status=@status,updated_at=now() WHERE id=@id AND is_trashed=FALSE;", conn, tx);
        cmd.Parameters.AddWithValue("id", id);
        cmd.Parameters.AddWithValue("status", status);
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
