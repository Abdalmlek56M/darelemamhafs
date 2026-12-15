using Dar.Modules.Academic.Features.CircleHub;
using Dar.Modules.Academic.Features.Circles;
using Dar.Modules.Academic.Features.Enrollments;
using Dar.Modules.Academic.Features.ScheduleSlots;
using Dar.Modules.Academic.Persistence;

namespace Dar.Modules.Academic;

/// <summary>Circles, their weekly schedule and enrollment writes, moved from the legacy API on the same URLs and JSON (Waves 2 and 3).</summary>
public static class AcademicModule
{
    public static IServiceCollection AddAcademicModule(this IServiceCollection services)
    {
        services.AddScoped<CircleReadRepository>();
        services.AddScoped<ScheduleSlotReadRepository>();
        services.AddScoped<CircleWriteRepository>();
        services.AddScoped<ScheduleSlotWriteRepository>();
        services.AddScoped<ScheduleDraftWriter>();
        services.AddScoped<EnrollmentWriteRepository>();
        services.AddScoped<EnrollmentCreateHandler>();
        services.AddScoped<EnrollmentBulkHandler>();
        services.AddScoped<EnrollmentPauseResumeHandler>();
        services.AddScoped<EnrollmentEndHandler>();
        services.AddScoped<CircleSaveHandler>();
        services.AddScoped<CircleWithScheduleHandler>();
        services.AddScoped<ScheduleSlotSaveHandler>();
        services.AddScoped<CircleAccessGuard>();
        services.AddScoped<CircleInviteHandler>();
        services.AddScoped<CircleHubHandler>();
        return services;
    }

    public static IEndpointRouteBuilder MapAcademicEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapCircleReads();
        app.MapScheduleSlotReads();
        app.MapCircleWrites();
        app.MapScheduleSlotWrites();
        app.MapEnrollmentWrites();
        app.MapCircleHubEndpoints();
        return app;
    }
}
