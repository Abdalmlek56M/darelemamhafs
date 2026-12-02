using Dar.Common.Accounts;
using Dar.Common.Security;

namespace Dar.UnitTests.Accounts;

/// <summary>Characterizes the credential rules and the password hash format moved out of the legacy host.</summary>
public sealed class LinkedAccountsTests
{
    [Fact]
    public void ValidCredentials_HaveNoErrors() =>
        Assert.Null(LinkedAccounts.ValidateCredentials("  zz_user  ", "secret1"));

    [Theory]
    [InlineData("ab")]
    [InlineData("")]
    [InlineData(null)]
    public void ShortUsername_IsRejectedWithTheArabicMessage(string? username)
    {
        var errors = LinkedAccounts.ValidateCredentials(username, "secret1");
        Assert.Equal("اسم المستخدم يجب أن يكون بين 3 و100 حرف.", Assert.Single(errors!["username"]));
    }

    [Fact]
    public void LongUsername_IsRejected() =>
        Assert.True(LinkedAccounts.ValidateCredentials(new string('a', 101), "secret1")!.ContainsKey("username"));

    [Theory]
    [InlineData("12345")]
    [InlineData("")]
    [InlineData(null)]
    public void ShortPassword_IsRejectedWithTheArabicMessage(string? password)
    {
        var errors = LinkedAccounts.ValidateCredentials("zz_user", password);
        Assert.Equal("كلمة المرور يجب ألا تقل عن 6 أحرف وألا تتجاوز 200 حرف.", Assert.Single(errors!["password"]));
    }

    [Fact]
    public void ErrorKeysFollowTheForm()
    {
        var errors = LinkedAccounts.ValidateCredentials("a", "b", "account.username", "account.password")!;
        Assert.Equal(["account.password", "account.username"], errors.Keys.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void StudentAccountsOnlyChangeTheirOwnPassword() =>
        Assert.Equal(["account.password.self"], LinkedAccounts.StudentPermissions);

    [Fact]
    public void PasswordHash_KeepsTheStoredFormatAndVerifies()
    {
        var hash = PasswordHash.Hash("secret1");
        Assert.StartsWith("pbkdf2-sha256$210000$", hash);
        Assert.True(PasswordHash.Verify("secret1", hash));
        Assert.False(PasswordHash.Verify("secret2", hash));
        Assert.False(PasswordHash.Verify("secret1", "pbkdf2-sha256$5$x$y"));
        Assert.False(PasswordHash.Verify("secret1", "garbage"));
    }
}
