using Dar.Modules.Attendance.Features.Payroll;
using Dar.Modules.Attendance.Persistence;

namespace Dar.Modules.Attendance;

/// <summary>Payroll lock, student and teacher attendance and the admin attendance requests, moved from the legacy API on the same URLs and JSON (Wave 4).</summary>
public static class AttendanceModule
{
    public static IServiceCollection AddAttendanceModule(this IServiceCollection services)
    {
        services.AddScoped<PayrollLockRepository>();
        services.AddScoped<PayrollLockHandler>();
        return services;
    }

    public static IEndpointRouteBuilder MapAttendanceEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPayrollLocks();
        return app;
    }
}
