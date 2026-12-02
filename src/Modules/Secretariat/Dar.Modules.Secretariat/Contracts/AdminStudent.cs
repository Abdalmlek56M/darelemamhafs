namespace Dar.Modules.Secretariat.Contracts;

/// <summary>
/// A student as the admin screens read it (/api/students). The three current-month money fields are
/// null for readers without finance.read.
/// </summary>
public sealed record AdminStudent(
    Guid Id, string StudentCode, string FullName, int? AgeYears, string? Phone, string? GuardianName,
    string? GuardianPhone, DateOnly JoinedOn, string Status, string? Notes, DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt, string CircleNames, decimal? CurrentMonthDue, decimal? CurrentMonthPaid,
    string? CurrentMonthPaymentStatus, string? Gender, string? GuardianGender);

/// <summary>A note written on a student or a teacher, with the display name of its author.</summary>
public sealed record PersonNote(Guid Id, string NoteText, DateTimeOffset CreatedAt, string CreatedBy);

public sealed record StudentEnrollment(
    Guid Id, Guid CircleId, string CircleName, string TeacherName, DateOnly StartsOn, DateOnly? EndsOn,
    decimal? AgreedMonthlyFee, string Status);

public sealed record PaymentHistoryItem(
    Guid Id, decimal Amount, DateTimeOffset PaidAt, string? Method, string? Reference, string? Note,
    bool HasReceipt, DateTimeOffset? VoidedAt, string? VoidReason, string? VoidBlockedReason);

public sealed record ChargeHistoryItem(
    Guid Id, DateOnly BillingMonth, decimal AmountDue, decimal PaidAmount, decimal Balance, string? Note,
    string CircleName, DateTimeOffset? VoidedAt, string? VoidReason, IReadOnlyList<PaymentHistoryItem> Payments);

public sealed record StudentAttendanceItem(
    Guid Id, DateOnly SessionDate, string CircleName, string StartsAt, string Status, string TeacherName,
    string? Note, DateTimeOffset MarkedAt);

/// <summary>GET /api/students/{id}/history: the student with enrollments, charges, notes and attendance.</summary>
public sealed record StudentHistory(
    AdminStudent Student, IReadOnlyList<StudentEnrollment> Enrollments, IReadOnlyList<ChargeHistoryItem> Charges,
    IReadOnlyList<PersonNote> Notes, IReadOnlyList<StudentAttendanceItem> Attendance, bool AttendanceVisible,
    long AttendanceTotal, long NotesTotal, bool FinanceVisible);
