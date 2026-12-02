using System.Text.Json.Serialization;
using Npgsql;

namespace Dar.Api.Features.Health;

public sealed record HealthStatusResponse(string Status);

/// <summary>The authenticated health card; the build stage is the host assembly version.</summary>
public sealed record HealthDetailsResponse(
    string Status, string Service, string Database,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Stage);

public static class HealthEndpoints
{
    private const string ServiceName = "Dar.Api";

    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/health").WithTags("health");

        // Public answers expose status only (P0-14); build details stay behind /api/health/details.
        group.MapGet("", async (NpgsqlDataSource db, CancellationToken ct) =>
                await DatabaseUp(db, ct)
                    ? Results.Ok(new HealthStatusResponse("ok"))
                    : Results.Json(new HealthStatusResponse("degraded"), statusCode: StatusCodes.Status503ServiceUnavailable))
            .AllowAnonymous()
            .Produces<HealthStatusResponse>(StatusCodes.Status200OK)
            .Produces<HealthStatusResponse>(StatusCodes.Status503ServiceUnavailable)
            .WithName("GetHealth");

        group.MapGet("/live", () => Results.Ok(new { status = "ok" }))
            .AllowAnonymous();

        group.MapGet("/ready", async (IServiceProvider services, IConfiguration configuration, CancellationToken cancellationToken) =>
        {
            var connectionString = configuration.GetConnectionString("Default");
            if (string.IsNullOrWhiteSpace(connectionString))
                return Results.Json(new { status = "not-ready", database = "not-configured" }, statusCode: 503);

            try
            {
                var dataSource = services.GetRequiredService<NpgsqlDataSource>();
                await using var command = dataSource.CreateCommand("SELECT 1;");
                await command.ExecuteScalarAsync(cancellationToken);
                return Results.Ok(new { status = "ready", database = "connected" });
            }
            catch
            {
                return Results.Json(new { status = "not-ready", database = "unavailable" }, statusCode: 503);
            }
        }).AllowAnonymous();

        app.MapGet("/api/health/details", async (NpgsqlDataSource db, CancellationToken ct) =>
                await DatabaseUp(db, ct)
                    ? Results.Ok(new HealthDetailsResponse("ok", ServiceName, "connected", Stage()))
                    : Results.Json(new HealthDetailsResponse("degraded", ServiceName, "unavailable", null), statusCode: StatusCodes.Status503ServiceUnavailable))
            .RequireAuthorization()
            .Produces<HealthDetailsResponse>(StatusCodes.Status200OK)
            .Produces<HealthDetailsResponse>(StatusCodes.Status503ServiceUnavailable)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .WithName("GetHealthDetails")
            .WithTags("health");

        return app;
    }

    private static string Stage() => $"v{typeof(HealthEndpoints).Assembly.GetName().Version?.ToString(3) ?? "unknown"}";

    private static async Task<bool> DatabaseUp(NpgsqlDataSource db, CancellationToken ct)
    {
        try
        {
            await using var command = db.CreateCommand("SELECT 1;");
            await command.ExecuteScalarAsync(ct);
            return true;
        }
        catch (NpgsqlException)
        {
            return false;
        }
    }
}
