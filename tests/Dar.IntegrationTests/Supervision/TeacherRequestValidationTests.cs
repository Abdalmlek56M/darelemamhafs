using System.Net;
using System.Net.Http.Json;
using Dar.Common.Domain;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace Dar.IntegrationTests.Supervision;

public sealed class TeacherRequestValidationTests(SupervisionFixture fixture) : IClassFixture<SupervisionFixture>
{
    private HttpClient LoggedInTeacher()
    {
        var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Development");
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["ConnectionStrings:Default"] = fixture.ConnectionString,
                    ["Auth:Otp:Pepper"] = "integration-test-pepper-1234567890"
                }));
        });
        var client = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });
        var login = client.PostAsJsonAsync("/api/v1/auth/password", new { username = "teacher1", password = SupervisionFixture.Password, rememberMe = false }).GetAwaiter().GetResult();
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        return client;
    }

    private static string Iso(DateOnly date) => date.ToString("yyyy-MM-dd");

    [Fact]
    public async Task AbsenceRequest_OnADateThatIsNotTheSlotWeekday_IsRefused()
    {
        using var teacher = LoggedInTeacher();
        var sameWeekday = CairoTime.Today().AddDays(14);
        var response = await teacher.PostAsJsonAsync("/api/v1/teacher/requests",
            new { type = "absence", scheduleSlotId = SupervisionFixture.SS1, date = Iso(sameWeekday.AddDays(1)), reason = "سبب كافٍ للطلب" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task AbsenceRequest_Twice_ForTheSameSlotAndDate_IsAConflict()
    {
        using var teacher = LoggedInTeacher();
        var sameWeekday = CairoTime.Today().AddDays(21);
        var body = new { type = "absence", scheduleSlotId = SupervisionFixture.SS1, date = Iso(sameWeekday), reason = "سبب كافٍ للطلب" };
        Assert.Equal(HttpStatusCode.Created, (await teacher.PostAsJsonAsync("/api/v1/teacher/requests", body)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await teacher.PostAsJsonAsync("/api/v1/teacher/requests", body)).StatusCode);
    }
}
