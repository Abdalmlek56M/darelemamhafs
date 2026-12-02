using System.Globalization;
using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Dar.Modules.Academic.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Features.ScheduleSlots;

/// <summary>The answer of a slot update: the saved slot with its active flag.</summary>
public sealed record UpdatedScheduleSlot(Guid Id, Guid CircleId, int DayOfWeek, string StartsAt, int DurationMinutes, bool IsActive);

/// <summary>POST /api/schedule-slots and PUT /api/schedule-slots/{id}. Same checks, order, statuses and messages as the legacy API.</summary>
public sealed class ScheduleSlotSaveHandler(NpgsqlDataSource db, ScheduleSlotWriteRepository slots)
{
    private const string Isolation = "تعديل جدول المواعيد يتطلب مستوى العزل READ COMMITTED لضمان فحص التداخل بعد القفل.";

    public async Task<IResult> CreateAsync(ScheduleSlotWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        // The legacy create does not trim the time text (the update does): keep both exactly.
        if (request.CircleId == Guid.Empty ||
            request.DayOfWeek is < 0 or > 6 || request.DurationMinutes is < 15 or > 360 ||
            !TimeOnly.TryParseExact(request.StartsAt, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var startsAt))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["schedule"] = ["حدد الحلقة واليوم والوقت، واجعل مدة الحلقة من 15 إلى 360 دقيقة."] });
        try
        {
            await using var conn = await db.OpenConnectionAsync(ct);
            var id = await slots.InsertAsync(conn, request.CircleId, request.DayOfWeek, startsAt, request.DurationMinutes, ct);
            if (id is null) return Conflict("الحلقة غير موجودة أو متوقفة أو لم تُسند إلى معلمة. فعّل الحلقة وحدد المعلمة المسؤولة أولًا.");
            await AuditLogWriter.WriteAsync(conn, null, AuditActor.IdOf(principal), null, "schedule.create", "circle_schedule_slot", id.Value,
                detailsJson: JsonSerializer.Serialize(new { dayOfWeek = request.DayOfWeek, startsAt = startsAt.ToString("HH:mm"), durationMinutes = request.DurationMinutes }),
                cancellationToken: ct);
            return Results.Created($"/api/schedule-slots/{id}",
                new SavedScheduleSlot(id.Value, request.CircleId, request.DayOfWeek, startsAt.ToString("HH:mm"), request.DurationMinutes));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505") { return Conflict("هذا الموعد مسجل للحلقة في اليوم والوقت نفسيهما بالفعل."); }
        catch (PostgresException ex) when (IsOverlap(ex)) { return Conflict("توجد حصة أخرى للمعلمة نفسها تتداخل مع هذا الموعد. اختر وقتًا غير متداخل؛ يُسمح بالمواعيد المتتالية."); }
        catch (PostgresException ex) when (ex.SqlState == "0A000") { return Conflict(Isolation); }
    }

    public async Task<IResult> UpdateAsync(Guid id, ScheduleSlotUpdateRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!CircleRules.IsValidSlot(request.DayOfWeek, request.DurationMinutes, request.StartsAt, out var startsAt))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["schedule"] = ["حدد اليوم والوقت، واجعل مدة الحلقة من 15 إلى 360 دقيقة."] });
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var state = await slots.LockAsync(conn, tx, id, ct);
        if (state is null) return await Refuse(tx, Results.NotFound(new { message = "الموعد غير موجود أو موجود في المهملات." }), ct);
        if (state.CircleIsTrashed) return await Refuse(tx, Results.NotFound(new { message = "حلقة هذا الموعد غير موجودة." }), ct);
        var active = request.IsActive ?? state.IsActive;
        if (active && (!state.CircleIsActive || state.TeacherId is null))
            return await Refuse(tx, Conflict("لا يمكن تفعيل الموعد بينما الحلقة متوقفة أو بلا معلمة. فعّل الحلقة وحدد المعلمة أولًا."), ct);
        try
        {
            await slots.UpdateAsync(conn, tx, id, request.DayOfWeek, startsAt, request.DurationMinutes, active, ct);
            var afterJson = await slots.ReadJsonAsync(conn, tx, id, ct);
            await AuditLogWriter.WriteAsync(conn, tx, AuditActor.IdOf(principal), null, "schedule.update", "circle_schedule_slot", id,
                detailsJson: JsonSerializer.Serialize(new
                {
                    circleId = state.CircleId, dayOfWeek = request.DayOfWeek, startsAt = startsAt.ToString("HH:mm"),
                    durationMinutes = request.DurationMinutes, isActive = active
                }),
                beforeJson: state.BeforeJson, afterJson: afterJson,
                requestPath: $"/api/schedule-slots/{id}", httpMethod: "PUT", canRestore: true, cancellationToken: ct);
            await tx.CommitAsync(ct);
            return Results.Ok(new UpdatedScheduleSlot(id, state.CircleId, request.DayOfWeek, startsAt.ToString("HH:mm"), request.DurationMinutes, active));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            return await Refuse(tx, Conflict("هذا الموعد مسجل بالفعل لنفس الحلقة واليوم والوقت. استخدم الموعد الموجود بدل إنشاء موعد مكرر."), ct);
        }
        catch (PostgresException ex) when (IsOverlap(ex))
        {
            return await Refuse(tx, Conflict("لم يتم تحديث الموعد (تم التراجع): توجد حصة أخرى للمعلمة نفسها تتداخل مع الموعد الجديد. اختر وقتًا غير متداخل."), ct);
        }
        catch (PostgresException ex) when (ex.SqlState == "0A000") { return await Refuse(tx, Conflict(Isolation), ct); }
    }

    private static bool IsOverlap(PostgresException ex) => ex.SqlState == "23514" && ex.ConstraintName == "ck_teacher_schedule_no_overlap";

    private static IResult Conflict(string message) => Results.Conflict(new { message });

    private static async Task<IResult> Refuse(NpgsqlTransaction tx, IResult answer, CancellationToken ct)
    {
        await tx.RollbackAsync(ct);
        return answer;
    }
}
