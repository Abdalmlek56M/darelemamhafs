using Dar.Common.Enrollments;
using Npgsql;

namespace DarEltahfeez.Api;

// The status history lives in Dar.Common (shared with the new host); these names stay for the enrollment routes.
public static partial class DomainEndpoints
{
    private static Task EnsureEnrollmentStatusBaselineAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, DateOnly startsOn, string currentStatus, Guid actorId, CancellationToken ct) =>
        EnrollmentStatusEvents.EnsureBaselineAsync(conn, tx, enrollmentId, startsOn, currentStatus, actorId, ct);

    private static Task InsertEnrollmentStatusEventAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, string actionCode, string status, DateOnly effectiveOn, string? reason, Guid actorId, CancellationToken ct) =>
        EnrollmentStatusEvents.InsertAsync(conn, tx, enrollmentId, actionCode, status, effectiveOn, reason, actorId, ct);

    private static Task<DateOnly?> GetLatestEnrollmentStatusDateAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid enrollmentId, CancellationToken ct) =>
        EnrollmentStatusEvents.LatestDateAsync(conn, tx, enrollmentId, ct);
}
