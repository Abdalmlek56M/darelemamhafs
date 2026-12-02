using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Permissions;
using Dar.Modules.Attendance.Contracts;

namespace Dar.Modules.Attendance.Features.Payroll;

/// <summary>
/// GET /api/admin/payroll/lock?month=YYYY-MM (finance.read), POST /api/admin/payroll/lock (finance.edit) and
/// POST /api/admin/payroll/unlock (users.manage) on the same URLs, JSON, statuses and Arabic messages as the
/// legacy API. The two writes cover the whole school, so a restricted account is refused.
/// </summary>
public static class PayrollLockEndpoints
{
    public static IEndpointRouteBuilder MapPayrollLocks(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/payroll/lock", GetAsync)
            .RequireAuthorization("finance.read")
            .Produces<PayrollLockState>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("GetPayrollLock").WithTags("attendance");

        app.MapPost("/api/admin/payroll/lock", LockAsync)
            .RequireAuthorization("finance.edit")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<PayrollLockState>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .WithName("LockPayrollMonth").WithTags("attendance");

        app.MapPost("/api/admin/payroll/unlock", UnlockAsync)
            .RequireAuthorization("users.manage")
            .AddEndpointFilter<UnscopedOnlyEndpointFilter>()
            .Produces<PayrollLockState>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces<ApiMessage>(StatusCodes.Status404NotFound)
            .WithName("UnlockPayrollMonth").WithTags("attendance");
        return app;
    }

    private static Task<IResult> GetAsync(string? month, PayrollLockHandler handler, CancellationToken ct) =>
        handler.GetAsync(month, ct);

    private static Task<IResult> LockAsync(PayrollLockRequest request, ClaimsPrincipal principal, PayrollLockHandler handler, CancellationToken ct) =>
        handler.LockAsync(request, principal, ct);

    private static Task<IResult> UnlockAsync(PayrollLockRequest request, ClaimsPrincipal principal, PayrollLockHandler handler, CancellationToken ct) =>
        handler.UnlockAsync(request, principal, ct);
}
