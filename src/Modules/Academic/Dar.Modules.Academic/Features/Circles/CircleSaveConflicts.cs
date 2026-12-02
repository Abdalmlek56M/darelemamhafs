using Npgsql;

namespace Dar.Modules.Academic.Features.Circles;

/// <summary>Which circle save failed: a plain one or one saved atomically with its weekly slots, creating or updating.</summary>
internal enum CircleSaveKind { Create, Update, CreateWithSchedule, UpdateWithSchedule }

/// <summary>Turns a database rule violation of a circle save into the legacy answer (same status and Arabic text).</summary>
internal static class CircleSaveConflicts
{
    private const string AtomicPrefix = "لم تُحفظ الحلقة ولا مواعيدها (تم التراجع عن كل التغييرات). ";
    private const string Isolation = "تعديل جدول المواعيد يتطلب مستوى العزل READ COMMITTED لضمان فحص التداخل بعد القفل.";

    /// <summary>The answer for the violation, or null when it is not one the legacy API handled.</summary>
    public static IResult? From(PostgresException ex, CircleSaveKind kind)
    {
        var atomic = kind is CircleSaveKind.CreateWithSchedule or CircleSaveKind.UpdateWithSchedule;
        var creating = kind is CircleSaveKind.Create or CircleSaveKind.CreateWithSchedule;
        if (ex.SqlState == "23505")
            return Conflict(atomic && IsDuplicateSlot(ex) ? AtomicPrefix + "أحد المواعيد مسجل بالفعل لنفس الحلقة في اليوم والوقت نفسيهما." : "كود الحلقة مستخدم بالفعل.");
        if (ex.SqlState == "23503")
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["teacherId"] = ["المعلمة المختارة غير موجودة."] });
        if (ex.SqlState == "23514" && ex.ConstraintName == "ck_teacher_schedule_no_overlap")
            return Conflict(OverlapMessage(atomic, creating));
        if (ex.SqlState == "0A000") return Conflict(Isolation);
        return null;
    }

    private static string OverlapMessage(bool atomic, bool creating) => (atomic, creating) switch
    {
        (false, true) => "لا يمكن إسناد هذه المعلمة للحلقة؛ لديها حصة أخرى تتداخل مع أحد مواعيد الحلقة. عدّل المواعيد أولًا.",
        (false, false) => "لا يمكن إسناد هذه المعلمة للحلقة أو تفعيلها؛ لديها حصة أخرى تتداخل مع أحد مواعيد الحلقة. عدّل المواعيد أولًا.",
        (true, true) => AtomicPrefix + "توجد حصة أخرى للمعلمة نفسها تتداخل مع أحد مواعيد الحلقة. عدّل المواعيد ثم أعد المحاولة.",
        (true, false) => AtomicPrefix + "لا يمكن إسناد هذه المعلمة للحلقة أو تفعيلها؛ لديها حصة أخرى تتداخل مع أحد مواعيد الحلقة. عدّل المواعيد أولًا."
    };

    private static bool IsDuplicateSlot(PostgresException ex) =>
        ex.ConstraintName is "uq_circle_schedule_slots_not_trashed_day_time" or "circle_schedule_slots_circle_id_day_of_week_starts_at_key";

    private static IResult Conflict(string message) => Results.Conflict(new { message });
}
