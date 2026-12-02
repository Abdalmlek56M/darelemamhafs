using Dar.Common.Domain;
using Dar.Modules.Attendance.Contracts;

namespace Dar.Modules.Attendance.Domain;

/// <summary>The live slot a teacher mark hangs on, with its circle's assigned teacher.</summary>
public sealed record SlotInfo(Guid CircleId, Guid? AssignedTeacherId, string AssignedTeacherName, TimeOnly StartsAt, int DurationMinutes, short DayOfWeek);

/// <summary>The mark already saved for a slot and date: who was marked, at which rate, for how many minutes.</summary>
public sealed record ExistingAttendance(Guid TeacherId, decimal HourlyRate, int DurationMinutes);

/// <summary>Everything the upsert writes. Payable is for a new row, ConflictPayable for the row that already exists.</summary>
public sealed record MarkValues(
    Guid SlotId, Guid CircleId, Guid TeacherId, DateOnly SessionDate, TimeOnly StartsAt, int DurationMinutes, string Status,
    decimal HourlyRate, decimal Payable, decimal ConflictPayable, string? Note, Guid Actor);

/// <summary>The id and the pay the database kept after the upsert.</summary>
public sealed record SavedMark(Guid Id, decimal Payable, decimal HourlyRate);

/// <summary>The pure rules of marking a teacher: which requests are well formed, the substitute note and the pay of the row.</summary>
public static class TeacherAttendanceRules
{
    private static readonly string[] Statuses = ["present", "absent", "cancelled"];

    public static bool IsWellFormed(TeacherAttendanceMarkRequest request) =>
        request.ScheduleSlotId != Guid.Empty && request.SessionDate != default && Statuses.Contains(request.Status, StringComparer.Ordinal);

    /// <summary>The note of a substitute mark names the assigned teacher; any note the admin typed follows it.</summary>
    public static string? NoteFor(bool isSubstitute, string assignedTeacherName, string? note) =>
        isSubstitute
            ? $"بديلة عن {assignedTeacherName}" + (string.IsNullOrWhiteSpace(note) ? string.Empty : $" · {note.Trim()}")
            : note?.Trim();

    /// <summary>
    /// The pay of the new row (present only, at the rate the same teacher already had on this slot and date) and the pay a
    /// row that already exists keeps. False when either amount passes the money limit.
    /// </summary>
    public static bool TryPay(string status, decimal teacherRate, int slotMinutes, Guid teacherId, ExistingAttendance? existing,
        out decimal payable, out decimal conflictPayable)
    {
        payable = 0m;
        conflictPayable = 0m;
        var sameTeacher = existing is not null && existing.TeacherId == teacherId;
        var effectiveRate = sameTeacher ? existing!.HourlyRate : teacherRate;
        var existingMinutes = existing?.DurationMinutes ?? 0;
        if (existingMinutes > 0 && !Money.TryCalculateTeacherPayableAmount(effectiveRate, existingMinutes, out conflictPayable)) return false;
        return status != "present" || Money.TryCalculateTeacherPayableAmount(effectiveRate, slotMinutes, out payable);
    }
}
