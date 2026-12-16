using System.Text.Json;
using Dar.Modules.Identity.Features.AdminUsers;

namespace Dar.UnitTests.Identity;

/// <summary>The users screen reads these answers by name and order, as the legacy API wrote them (anonymous objects there, records here).</summary>
public sealed class AdminUserJsonShapeTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly Guid A = Guid.Parse("11111111-1111-4111-8111-111111111111");
    private static readonly Guid B = Guid.Parse("22222222-2222-4222-8222-222222222222");

    [Fact]
    public void A_listed_account_keeps_the_legacy_property_order()
    {
        var user = new AdminUserResponse(A, "u", "n", true, false, null, null, new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero), ["a"], [B], [], null);
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","username":"u","displayName":"n","isActive":true,"isLocked":false,"teacherId":null,"lockReason":null,"createdAt":"2026-01-01T00:00:00+00:00","permissionCodes":["a"],"scopeCircleIds":["22222222-2222-4222-8222-222222222222"],"scopeTeacherIds":[],"gender":null,"roleCode":"student","email":null,"googleLinked":false,"studentId":null,"guardianStudentIds":null,"registrationSource":"admin","country":null,"nationality":null,"dateOfBirth":null,"phone":null,"isWhatsappConfirmed":false,"whatsappPhone":null,"telegramHandle":null,"nativeLanguage":null,"maritalStatus":null,"profileCompleted":true,"reviewRequestedAt":null}""",
            JsonSerializer.Serialize(user, Web));
    }

    [Fact]
    public void The_write_answers_keep_the_legacy_property_order()
    {
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","username":"u","displayName":"n","isActive":true,"isLocked":false,"teacherId":null,"gender":"male","permissionCodes":["a"],"roleCode":"student","email":null}""",
            JsonSerializer.Serialize(new CreatedAdminUser(A, "u", "n", true, false, null, "male", ["a"]), Web));
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","username":"u","displayName":"n","isActive":false,"gender":null,"permissionCodes":[],"roleCode":"student","email":null}""",
            JsonSerializer.Serialize(new UpdatedAdminUser(A, "u", "n", false, null, []), Web));
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","isLocked":true,"teacherId":null,"lockReason":"r"}""",
            JsonSerializer.Serialize(new UpdatedUserAccess(A, true, null, "r"), Web));
        Assert.Equal("""{"id":"11111111-1111-4111-8111-111111111111","isActive":false}""", JsonSerializer.Serialize(new DeactivatedAdminUser(A, false), Web));
    }

    [Fact]
    public void The_write_request_reads_the_camel_case_body_the_screen_sends()
    {
        var body = """{"username":"u","displayName":"n","password":"p","isActive":true,"permissionCodes":["a"],"teacherId":"11111111-1111-4111-8111-111111111111","isLocked":true,"lockReason":"r","gender":"male","scopeCircleIds":null,"scopeTeacherIds":[]}""";
        var request = JsonSerializer.Deserialize<AdminUserWriteRequest>(body, Web)!;
        Assert.Equal(A, request.TeacherId);
        Assert.Null(request.ScopeCircleIds);
        Assert.Empty(request.ScopeTeacherIds!);
    }
}
