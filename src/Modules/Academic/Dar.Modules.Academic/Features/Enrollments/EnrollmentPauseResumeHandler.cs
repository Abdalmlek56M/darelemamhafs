using System.Security.Claims;
using Dar.Common.Audit;
using Dar.Common.Enrollments;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Dar.Modules.Academic.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Features.Enrollments;

/// <summary>
/// PATCH /api/enrollments/{id}/pause and /resume. Each writes one status event dated no earlier than the last one and
/// never in the future. Same checks, order, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class EnrollmentPauseResumeHandler(NpgsqlDataSource db, EnrollmentWriteRepository repository)
{
    public async Task<IResult> PauseAsync(Guid id, EnrollmentStatusChangeRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (EnrollmentRules.ReasonTooLong(request.Reason)) return EnrollmentReplies.Problem("reason", "سبب الإيقاف يجب ألا يتجاوز 500 حرف.");
        var effectiveOn = request.EffectiveOn ?? EnrollmentReplies.Today();
        if (EnrollmentReplies.IsFuture(effectiveOn)) return EnrollmentReplies.Problem("effectiveOn", "تاريخ الإيقاف لا يمكن أن يكون في المستقبل.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var enrollment = await repository.LockAsync(conn, tx, id, null, ct);
        if (enrollment is null) return Results.NotFound();
        if (enrollment.Status != "active") return EnrollmentReplies.Conflict("لا يمكن إيقاف هذا الالتحاق؛ يجب أن تكون حالته نشطة.");
        if (EnrollmentRules.OutsidePeriod(enrollment.StartsOn, enrollment.EndsOn, effectiveOn)) return EnrollmentReplies.Problem("effectiveOn", "تاريخ الإيقاف يجب أن يقع داخل فترة الالتحاق.");
        var actor = AuditActor.IdOrEmpty(principal);
        var late = await EnrollmentHistoryGate.CheckAsync(conn, tx, id, enrollment, effectiveOn, actor, "effectiveOn", "لا يمكن تسجيل تغيير حالة بتاريخ يسبق آخر تغيير مسجل. استخدم تاريخًا مساويًا أو أحدث.", ct);
        if (late is not null) return late;
        return await ApplyAsync(conn, tx, id, "active", "paused", "enrollment.pause", effectiveOn, request.Reason, actor, ct);
    }

    public async Task<IResult> ResumeAsync(Guid id, EnrollmentStatusChangeRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (EnrollmentRules.ReasonTooLong(request.Reason)) return EnrollmentReplies.Problem("reason", "سبب الاستئناف يجب ألا يتجاوز 500 حرف.");
        var effectiveOn = request.EffectiveOn ?? EnrollmentReplies.Today();
        if (EnrollmentReplies.IsFuture(effectiveOn)) return EnrollmentReplies.Problem("effectiveOn", "تاريخ الاستئناف لا يمكن أن يكون في المستقبل.");

        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var enrollment = await LockOwnedAsync(conn, tx, id, ct);
        if (enrollment is null) return Results.NotFound();
        if (enrollment.Status != "paused") return EnrollmentReplies.Conflict("لا يمكن استئناف هذا الالتحاق؛ يجب أن تكون حالته متوقفة مؤقتًا.");
        if (await repository.HasOpenInCircleAsync(conn, tx, enrollment.StudentId, enrollment.CircleId, id, ct))
            return EnrollmentReplies.Conflict("لا يمكن استئناف الالتحاق لأن للطالب سجل التحاق نشطًا أو متوقفًا آخر بهذه الحلقة. أنهِ السجل الآخر أولًا لتجنب ازدواج التاريخ.");
        if (EnrollmentRules.OutsidePeriod(enrollment.StartsOn, enrollment.EndsOn, effectiveOn)) return EnrollmentReplies.Problem("effectiveOn", "تاريخ الاستئناف يجب أن يقع داخل فترة الالتحاق.");
        var actor = AuditActor.IdOrEmpty(principal);
        var late = await EnrollmentHistoryGate.CheckAsync(conn, tx, id, enrollment, effectiveOn, actor, "effectiveOn", "لا يمكن تسجيل الاستئناف بتاريخ يسبق آخر تغيير حالة مسجل.", ct);
        if (late is not null) return late;
        return await ApplyAsync(conn, tx, id, "paused", "active", "enrollment.resume", effectiveOn, request.Reason, actor, ct);
    }

    /// <summary>Resume locks the student row first, then the enrollment, the same order as every other student write.</summary>
    private async Task<LockedEnrollment?> LockOwnedAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, CancellationToken ct)
    {
        if (await repository.StudentOfAsync(conn, tx, id, ct) is not { } studentId) return null;
        if (!await repository.LockLiveStudentAsync(conn, tx, studentId, ct)) return null;
        return await repository.LockAsync(conn, tx, id, studentId, ct);
    }

    private async Task<IResult> ApplyAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, string from, string to, string action, DateOnly effectiveOn, string? reason, Guid actor, CancellationToken ct)
    {
        if (!await repository.ChangeStatusAsync(conn, tx, id, from, to, ct)) return EnrollmentReplies.Raced();
        await EnrollmentStatusEvents.InsertAsync(conn, tx, id, action, to, effectiveOn, reason, actor, ct);
        await tx.CommitAsync(ct);
        return Results.Ok(new EnrollmentStatusChange(id, to, effectiveOn));
    }
}
