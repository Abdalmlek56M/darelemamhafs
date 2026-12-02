using Dar.Modules.Attendance.Features.AdminRequests;
using Dar.Modules.Attendance.Features.Payroll;
using Dar.Modules.Attendance.Features.StudentAttendance;
using Dar.Modules.Attendance.Features.TeacherAttendance;
using Dar.Modules.Attendance.Persistence;

namespace Dar.Modules.Attendance;

/// <summary>Payroll lock, student and teacher attendance and the admin attendance requests, moved from the legacy API on the same URLs and JSON (Wave 4).</summary>
public static class AttendanceModule
{
    public static IServiceCollection AddAttendanceModule(this IServiceCollection services)
    {
        services.AddScoped<PayrollLockRepository>();
        services.AddScoped<PayrollLockHandler>();
        services.AddScoped<StudentAttendanceReadRepository>();
        services.AddScoped<StudentRosterRepository>();
        services.AddScoped<StudentSessionSummaryRepository>();
        services.AddScoped<StudentAttendanceWriteRepository>();
        services.AddScoped<StudentAttendanceMarkHandler>();
        services.AddScoped<TeacherAttendanceReadRepository>();
        services.AddScoped<TeacherAttendanceWriteRepository>();
        services.AddScoped<TeacherAttendanceMarkHandler>();
        services.AddScoped<TeacherDurationRepository>();
        services.AddScoped<TeacherDurationHandler>();
        services.AddScoped<AdminRequestRepository>();
        services.AddScoped<RequestEffectRestorer>();
        services.AddScoped<AdminRequestReviewHandler>();
        services.AddScoped<AdminRequestEditHandler>();
        services.AddScoped<AdminRequestReopenHandler>();
        return services;
    }

    public static IEndpointRouteBuilder MapAttendanceEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPayrollLocks();
        app.MapStudentAttendance();
        app.MapTeacherAttendance();
        app.MapAdminRequests();
        return app;
    }
}
