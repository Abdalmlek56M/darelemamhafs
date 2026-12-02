using Dar.Common.Enrollments;
using Dar.Modules.Academic.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Features.Enrollments;

/// <summary>
/// The check pause, resume and end share before they write: an enrollment that predates the status history gets its
/// first event, and a new change may not be dated before the latest recorded one.
/// </summary>
internal static class EnrollmentHistoryGate
{
    /// <summary>Null when the change may go ahead; otherwise the 400 for <paramref name="field"/> with <paramref name="message"/>.</summary>
    public static async Task<IResult?> CheckAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, LockedEnrollment enrollment, DateOnly effectiveOn, Guid actor, string field, string message, CancellationToken ct)
    {
        await EnrollmentStatusEvents.EnsureBaselineAsync(conn, tx, id, enrollment.StartsOn, enrollment.Status, actor, ct);
        var latest = await EnrollmentStatusEvents.LatestDateAsync(conn, tx, id, ct);
        return latest.HasValue && effectiveOn < latest.Value ? EnrollmentReplies.Problem(field, message) : null;
    }
}
