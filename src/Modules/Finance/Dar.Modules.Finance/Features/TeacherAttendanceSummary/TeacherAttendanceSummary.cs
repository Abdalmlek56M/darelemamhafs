using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Modules.Finance.Shared;
using Npgsql;

namespace Dar.Modules.Finance.Features.TeacherAttendanceSummary;

public sealed record TeacherAttendanceSummaryResponse(
    string BillingMonth, long SessionCount, long PresentCount, long PayableMinutes, decimal? PayableAmount);

public static class TeacherAttendanceSummaryEndpoint
{
    private const string Query = """
        SELECT COUNT(*),
               COUNT(*) FILTER (WHERE a.status='present'),
               COALESCE(SUM(a.duration_minutes) FILTER (WHERE a.status='present'),0),
               COALESCE(SUM(a.payable_amount) FILTER (WHERE a.status='present'),0)
        FROM teacher_attendance a JOIN circles c ON c.id=a.circle_id
        WHERE a.session_date>=@from AND a.session_date<@to AND a.is_trashed=FALSE AND c.is_trashed=FALSE
          AND {{CIRCLE:c.id}};
        """;

    /// <summary>GET /api/summary/teacher-attendance?month=YYYY-MM (attendance.access, scoped; the amount needs finance.read).</summary>
    public static IEndpointRouteBuilder MapTeacherAttendanceSummary(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/summary/teacher-attendance", async Task<IResult> (
                string? month, ClaimsPrincipal principal, NpgsqlDataSource db, CancellationToken ct) =>
            {
                if (!BillingMonth.TryParse(month, out var from)) return BillingMonth.Invalid();
                await using var cmd = await ScopeSql.CommandAsync(db, principal, Query, ct);
                cmd.Parameters.AddWithValue("from", from);
                cmd.Parameters.AddWithValue("to", from.AddMonths(1));
                await using var reader = await cmd.ExecuteReaderAsync(ct);
                await reader.ReadAsync(ct);
                var canReadFinance = principal.HasClaim("permission", "finance.read");
                return Results.Ok(new TeacherAttendanceSummaryResponse(
                    BillingMonth.Format(from),
                    reader.GetInt64(0),
                    reader.GetInt64(1),
                    reader.GetInt64(2),
                    canReadFinance ? reader.GetDecimal(3) : null));
            })
            .RequireAuthorization("attendance.access")
            .Produces<TeacherAttendanceSummaryResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("GetTeacherAttendanceSummary")
            .WithTags("finance");
        return app;
    }
}
