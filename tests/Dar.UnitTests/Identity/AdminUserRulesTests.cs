using Dar.Common.Permissions;
using Dar.Common.Security;
using Dar.Modules.Identity.Features.AdminUsers;

namespace Dar.UnitTests.Identity;

/// <summary>The no-database rules of the users screen, pinned to the legacy limits and Arabic messages.</summary>
public sealed class AdminUserRulesTests
{
    private static AdminUserWriteRequest Request(string username = "teacher1", string displayName = "معلمة", string? password = "secret1", string[]? codes = null) =>
        new(username, displayName, password, true, codes ?? ["dashboard.read"]);

    [Theory]
    [InlineData("ab", false)]
    [InlineData("abc", true)]
    [InlineData("  ab  ", false)]
    [InlineData("  abc  ", true)]
    public void Username_needs_three_to_a_hundred_characters_after_trimming(string username, bool ok) =>
        Assert.Equal(ok, AdminUserRules.CreateErrors(Request(username: username)) is null);

    [Fact]
    public void A_hundred_and_one_character_username_is_refused() =>
        Assert.Contains("username", AdminUserRules.CreateErrors(Request(username: new string('u', 101)))!.Keys);

    [Theory]
    [InlineData(null, false)]
    [InlineData("12345", false)]
    [InlineData("123456", true)]
    public void Create_password_needs_six_characters(string? password, bool ok) =>
        Assert.Equal(ok, AdminUserRules.CreateErrors(Request(password: password)) is null);

    [Fact]
    public void Create_password_is_capped_at_two_hundred_characters()
    {
        Assert.Null(AdminUserRules.CreateErrors(Request(password: new string('p', 200))));
        Assert.NotNull(AdminUserRules.CreateErrors(Request(password: new string('p', 201))));
    }

    [Fact]
    public void Every_bad_create_field_is_reported_under_its_own_name() =>
        Assert.Equal(["displayName", "password", "username"],
            AdminUserRules.CreateErrors(Request(username: "a", displayName: " ", password: ""))!.Keys.Order().ToArray());

    [Fact]
    public void The_create_password_message_is_the_legacy_text() =>
        Assert.Equal("كلمة المرور يجب ألا تقل عن 6 حرفًا وألا تتجاوز 200 حرف.", AdminUserRules.CreateErrors(Request(password: "1"))!["password"][0]);

    [Fact]
    public void Update_checks_the_display_name_before_the_username()
    {
        var errors = AdminUserRules.NameErrors(Request(username: "", displayName: ""))!;
        Assert.Equal(["displayName"], errors.Keys);
        Assert.Equal(["username"], AdminUserRules.NameErrors(Request(username: " "))!.Keys);
        Assert.Null(AdminUserRules.NameErrors(Request(username: "ab")));
    }

    [Fact]
    public void Permission_lists_must_exist_and_be_known()
    {
        Assert.Equal(["permissionCodes"], AdminUserRules.PermissionListErrors(null)!.Keys);
        Assert.Equal(["permissionCodes"], AdminUserRules.PermissionListErrors(["no.such.code"])!.Keys);
        Assert.Null(AdminUserRules.PermissionListErrors([]));
        Assert.Null(AdminUserRules.PermissionListErrors(["users.manage", "dashboard.read"]));
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("", true)]
    [InlineData("12345", false)]
    [InlineData("123456", true)]
    public void A_new_password_on_update_is_optional_but_not_shorter_than_six(string? password, bool ok) =>
        Assert.Equal(ok, AdminUserRules.NewPasswordErrors(password) is null);

    [Fact]
    public void Locking_needs_a_reason_and_unlocking_does_not()
    {
        Assert.NotNull(AdminUserRules.LockReasonErrors(true, "  "));
        Assert.Null(AdminUserRules.LockReasonErrors(true, "سفر"));
        Assert.Null(AdminUserRules.LockReasonErrors(false, null));
    }

    [Theory]
    [InlineData(" Female ", true, "female")]
    [InlineData("MALE", true, "male")]
    [InlineData("", true, null)]
    [InlineData("other", false, null)]
    public void Gender_is_normalised_or_refused(string value, bool ok, string? expected)
    {
        Assert.Equal(ok, AdminUserRules.GenderErrors(value, out var normalized) is null);
        Assert.Equal(expected, normalized);
    }

    [Fact]
    public void Keeping_users_manage_is_an_exact_code_match() =>
        Assert.True(AdminUserRules.KeepsUserManager(["a", "users.manage"]) && !AdminUserRules.KeepsUserManager(["Users.Manage"]));

    [Fact]
    public void The_authority_rule_is_the_shared_one_and_the_denial_text_is_fixed()
    {
        Assert.True(AccountAuthority.CanManage(["a", "b"], ["a"]));
        Assert.False(AccountAuthority.CanManage(["a"], ["a", "b"]));
        Assert.Equal("لا يمكنك تعديل حساب صلاحياته أعلى من صلاحياتك.", AccountAuthority.DeniedMessage);
    }

    [Fact]
    public void Password_hashes_keep_the_legacy_format_and_old_hashes_still_verify()
    {
        var hash = PasswordHash.Hash("secret1");
        Assert.StartsWith("pbkdf2-sha256$210000$", hash);
        Assert.True(PasswordHash.Verify("secret1", hash));
        Assert.False(PasswordHash.Verify("secret2", hash));
        // A hash made once by the legacy host (fixed salt, 210000 rounds) must verify forever: no forced re-hash.
        var salt = Convert.ToBase64String(new byte[16]);
        var raw = System.Security.Cryptography.Rfc2898DeriveBytes.Pbkdf2("pw-legacy", new byte[16], 210_000, System.Security.Cryptography.HashAlgorithmName.SHA256, 32);
        Assert.True(PasswordHash.Verify("pw-legacy", $"pbkdf2-sha256$210000${salt}${Convert.ToBase64String(raw)}"));
    }
}
