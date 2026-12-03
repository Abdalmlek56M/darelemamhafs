using Dar.Modules.Auditing;
using Dar.Modules.Auditing.Features.Trash;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Dar.UnitTests.Auditing;

/// <summary>The trash auto-purge timer of dar-legacy lives on the new host too, switched on by configuration so exactly one host runs it.</summary>
public sealed class TrashPurgeScheduleTests
{
    [Theory]
    [InlineData(null, 360)]
    [InlineData(4, 360)]
    [InlineData(10081, 360)]
    [InlineData(5, 5)]
    [InlineData(10080, 10080)]
    [InlineData(60, 60)]
    public void The_interval_is_the_configured_minutes_inside_5_to_10080_else_six_hours(int? configured, int expectedMinutes)
    {
        var schedule = TrashPurgeSchedule.From(configured);
        Assert.Equal(TimeSpan.FromMinutes(expectedMinutes), schedule.Interval);
        Assert.Equal(TimeSpan.FromMinutes(2), schedule.StartupDelay);
    }

    [Theory]
    [InlineData(null, false)]
    [InlineData("false", false)]
    [InlineData("true", true)]
    public void The_worker_is_registered_only_when_switched_on(string? enabled, bool registered)
    {
        var settings = new Dictionary<string, string?> { ["Trash:AutoPurge:Enabled"] = enabled };
        var services = new ServiceCollection().AddAuditingModule(new ConfigurationBuilder().AddInMemoryCollection(settings).Build());
        Assert.Equal(registered, services.Any(d => d.ServiceType == typeof(IHostedService)));
    }
}
