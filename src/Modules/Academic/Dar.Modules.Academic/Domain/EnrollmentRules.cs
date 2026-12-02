using Dar.Modules.Academic.Contracts;

namespace Dar.Modules.Academic.Domain;

/// <summary>Pure enrollment rules moved from the legacy endpoints (same limits, same results).</summary>
public static class EnrollmentRules
{
    public const int MaxBulkStudents = 200;
    public const int MaxReasonLength = 500;

    /// <summary>The students a bulk request names: the explicit list wins, empty ids and repeats are dropped, at most 200.</summary>
    public static BulkEnrollmentStudent[] BulkStudents(BulkEnrollmentWriteRequest request) =>
        (request.Students is { Count: > 0 }
            ? request.Students.Where(item => item.StudentId != Guid.Empty).GroupBy(item => item.StudentId).Select(group => group.First())
            : (request.StudentIds ?? []).Where(value => value != Guid.Empty).Distinct().Select(value => new BulkEnrollmentStudent(value, null)))
        .Take(MaxBulkStudents).ToArray();

    /// <summary>True when the date lies outside the enrollment's own period (before its start or after its end).</summary>
    public static bool OutsidePeriod(DateOnly startsOn, DateOnly? endsOn, DateOnly date) =>
        date < startsOn || (endsOn.HasValue && date > endsOn.Value);

    public static bool ReasonTooLong(string? reason) => reason?.Length > MaxReasonLength;
}
