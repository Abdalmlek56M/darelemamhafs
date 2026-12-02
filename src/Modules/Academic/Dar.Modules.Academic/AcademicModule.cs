using Dar.Modules.Academic.Features.Circles;
using Dar.Modules.Academic.Features.ScheduleSlots;
using Dar.Modules.Academic.Persistence;

namespace Dar.Modules.Academic;

/// <summary>Circles and their weekly schedule, moved from the legacy API on the same URLs and JSON (Wave 2).</summary>
public static class AcademicModule
{
    public static IServiceCollection AddAcademicModule(this IServiceCollection services)
    {
        services.AddScoped<CircleReadRepository>();
        services.AddScoped<ScheduleSlotReadRepository>();
        return services;
    }

    public static IEndpointRouteBuilder MapAcademicEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapCircleReads();
        app.MapScheduleSlotReads();
        return app;
    }
}
