using Dar.Modules.Meet.Application;
using Dar.Modules.Meet.Features.Calendar;
using Dar.Modules.Meet.Features.Circles;
using Dar.Modules.Meet.Features.Events;
using Dar.Modules.Meet.Features.Control;
using Dar.Modules.Meet.Features.Internal;
using Dar.Modules.Meet.Features.Media;
using Dar.Modules.Meet.Infrastructure;
using Dar.Modules.Meet.LiveKit;
using Dar.Modules.Meet.LiveKit.Recording;
using Dar.Modules.Meet.Persistence;

namespace Dar.Modules.Meet;

public static class MeetModule
{
    public static IServiceCollection AddMeetModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<MeetOptions>(configuration.GetSection(MeetOptions.SectionName));
        services.AddSingleton<MeetCrypto>();
        services.AddSingleton<MeetGoogleOAuth>();
        services.AddSingleton<MeetGoogleCalendarClient>();
        services.AddScoped<MeetCalendarRepository>();
        services.AddScoped<MeetScopeRepository>();
        services.AddScoped<MeetBotJobRepository>();
        services.AddScoped<MeetMediaRepository>();
        services.AddScoped<MeetAlertRepository>();
        services.AddScoped<CalendarSyncService>();
        services.AddHostedService<Workers.CalendarSyncWorker>();
        services.AddHostedService<Workers.MeetSchedulerWorker>();
        services.AddHostedService<Workers.MeetAlertNotifier>();
        services.AddHttpClient("meet-telegram", client => client.Timeout = TimeSpan.FromSeconds(15));
        // The sweep calls LiveKit every few seconds; failures are logged by the client itself.
        services.AddHttpClient("livekit-server", client => client.Timeout = TimeSpan.FromSeconds(10)).RemoveAllLoggers();
        services.AddSingleton(_ => LiveKitOptions.FromConfiguration(configuration));
        services.AddSingleton<LiveKitTokenService>();
        services.AddSingleton<LiveKitServerClient>();
        services.AddScoped<LiveKitRoomRepository>();
        services.AddScoped<LiveKitParticipantRepository>();
        services.AddScoped<LiveKitEnforcementRepository>();
        services.AddScoped<LiveKitSeatEnforcer>();
        services.AddScoped<LiveKitHostSeatRepository>();
        services.AddScoped<LiveKitHostSeatEnforcer>();
        services.AddHostedService<LiveKitEnforcementService>();
        services.AddScoped<LiveKitGuestRepository>();
        services.AddScoped<LiveKitGuestAccess>();
        services.AddLiveKitGuestRateLimits();
        services.AddScoped<LiveKitSessionAttendance>();
        services.AddScoped<LiveKitRoomJanitor>();
        services.AddScoped<RoomStateRepository>();
        services.AddScoped<RoomBroadcaster>();
        services.AddScoped<RoomHostActions>();
        services.AddScoped<RoomCallerResolver>();
        services.AddScoped<RoomHostAuthority>();
        services.AddSingleton<LiveUserRateLimits>();
        services.AddScoped<BoardRepository>();
        services.AddScoped<BoardAssetRepository>();
        services.AddScoped<CircleRoomRepository>();
        services.Configure<RecordingOptions>(configuration.GetSection(RecordingOptions.SectionName));
        services.AddSingleton<LiveKitEgressClient>();
        services.AddScoped<RecordingRepository>();
        services.AddScoped<RecordingFilesRepository>();
        services.AddScoped<RecordingWorkerRepository>();
        services.AddScoped<RecordingCoordinator>();
        services.AddScoped<RecordingModeService>();
        services.AddHostedService<RecordingSweepService>();


        return services;
    }

    public static IEndpointRouteBuilder MapMeetEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/meet").WithTags("meet");
        group.MapMeetCalendar();
        group.MapMeetEvents();
        group.MapMeetCircles();
        group.MapMeetMedia();
        group.MapMeetControl();
        group.MapMeetRecordings();

        // Loopback-only control plane for the recorder. Nginx never proxies this prefix and
        // every call needs the service token (Meet__InternalToken).
        var internalGroup = app.MapGroup("/internal/meet").WithTags("meet-internal");
        internalGroup.MapMeetBotJobs();
        internalGroup.MapRecordingWorker();
        app.MapLiveKitRoomEndpoints();
        app.MapLiveKitAccessEndpoints();
        app.MapLiveKitHostControlEndpoints();
        app.MapLiveKitAttendanceEndpoints();
        app.MapLiveKitGuestEndpoints();
        app.MapRoomLiveEndpoints();
        app.MapBoardEndpoints();
        app.MapBoardAssetEndpoints();
        app.MapCircleRoomEndpoints();
        app.MapRecordingLiveEndpoints();
        app.MapRecordingWebhook();

        return app;
    }
}
