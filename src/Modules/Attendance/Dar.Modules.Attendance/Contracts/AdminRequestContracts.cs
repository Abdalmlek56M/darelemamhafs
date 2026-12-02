namespace Dar.Modules.Attendance.Contracts;

/// <summary>One teacher request (absence, cancellation or correction) as the admin screen lists it.</summary>
public sealed record AdminRequestRow(
    Guid Id, string Type, string TeacherName, Guid TeacherId, string CircleName, Guid CircleId, DateOnly? Date, string Reason,
    string Status, DateTimeOffset CreatedAt, string? Payload, string? ReviewNote, DateTimeOffset? ReviewedAt, Guid? AttendanceId);

/// <summary>GET /api/admin/requests: the rows and how many came back.</summary>
public sealed record AdminRequestList(int Count, IReadOnlyList<AdminRequestRow> Requests);

/// <summary>Body of POST /api/admin/requests/{id}/review: approve or reject, with an optional note (up to 2000 characters).</summary>
public sealed record AdminReviewRequest(bool Approve, string? Note);

/// <summary>Body of PUT /api/admin/requests/{id}: a pending request's reason (3 characters at least), date and JSON payload.</summary>
public sealed record AdminRequestEditRequest(string? Reason, DateOnly? Date, string? Payload);

/// <summary>The request and the status it has now (review, edit and reopen answer with it).</summary>
public sealed record RequestStatusReply(Guid Id, string Status);

/// <summary>The answer of POST /api/admin/requests/{id}/delete.</summary>
public sealed record RequestDeletedReply(Guid Id, bool Deleted);
