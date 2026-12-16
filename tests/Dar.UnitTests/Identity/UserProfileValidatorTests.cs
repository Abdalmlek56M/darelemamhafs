using Dar.Common.Domain;
using Dar.Modules.Identity.Features.Profile;
using Xunit;

namespace Dar.UnitTests.Identity;

public sealed class UserProfileValidatorTests
{
    [Theory]
    [InlineData(3, 9, 19)]
    [InlineData(3, 10, 20)]
    [InlineData(12, 31, 20)]
    public void AgeCountsOnlyCompletedBirthdays(int month, int day, int expected) =>
        Assert.Equal(expected, MemberAge.On(new DateOnly(2006, 3, 10), new DateOnly(2026, month, day)));

    private static UserProfileInput ValidInput() => new(
        FirstName: "أحمد",
        MiddleName: "محمود",
        LastName: "الشافعي",
        Country: "مصر",
        Nationality: "مصري",
        DateOfBirth: "2002-05-14",
        Phone: "+20 10 1234 5678",
        IsWhatsappConfirmed: true,
        WhatsappPhone: null,
        TelegramHandle: "ahmed_hafs",
        NativeLanguage: "العربية",
        MaritalStatus: "single",
        Gender: "male");

    [Fact]
    public void Validate_AcceptsCompleteProfile_AndNormalizesPhoneAndTelegram()
    {
        var result = UserProfileValidator.Validate(ValidInput());

        Assert.Equal("أحمد محمود الشافعي", result.DisplayName);
        Assert.Equal("+201012345678", result.Phone);
        Assert.Equal("+201012345678", result.WhatsappPhone);
        Assert.True(result.IsWhatsappConfirmed);
        Assert.Equal("@ahmed_hafs", result.TelegramHandle);
        Assert.Equal("single", result.MaritalStatus);
        Assert.Equal("male", result.Gender);
    }

    [Fact]
    public void Validate_NormalizesArabicDigitsInPhone_AndAllowsEmptyTelegram()
    {
        var input = ValidInput() with { Phone = "٠٠٢٠١٠٩٨٧٦٥٤٣٢", TelegramHandle = "   " };

        var result = UserProfileValidator.Validate(input);

        Assert.Equal("+201098765432", result.Phone);
        Assert.Null(result.TelegramHandle);
    }

    [Fact]
    public void Validate_RequiresAlternateWhatsappPhone_WhenMainPhoneNotConfirmed()
    {
        var missingAlt = ValidInput() with { IsWhatsappConfirmed = false, WhatsappPhone = "" };
        Assert.Throws<AppException>(() => UserProfileValidator.Validate(missingAlt));

        var withAlt = ValidInput() with { IsWhatsappConfirmed = false, WhatsappPhone = "+966501234567" };
        var ok = UserProfileValidator.Validate(withAlt);
        Assert.False(ok.IsWhatsappConfirmed);
        Assert.Equal("+966501234567", ok.WhatsappPhone);
    }

    [Theory]
    [InlineData("2026-01-01")] // younger than 4 years
    [InlineData("1900-01-01")] // older than 110 years
    [InlineData("14-05-2002")] // wrong format
    public void Validate_RejectsInvalidDateOfBirth(string badDob)
    {
        var input = ValidInput() with { DateOfBirth = badDob };
        Assert.Throws<AppException>(() => UserProfileValidator.Validate(input));
    }

    [Fact]
    public void Validate_RejectsUnknownMaritalStatus()
    {
        var input = ValidInput() with { MaritalStatus = "invalid_status" };
        Assert.Throws<AppException>(() => UserProfileValidator.Validate(input));
    }

    [Fact]
    public void Validate_RejectsInvalidTelegramHandle()
    {
        var input = ValidInput() with { TelegramHandle = "not valid handle !!" };
        Assert.Throws<AppException>(() => UserProfileValidator.Validate(input));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("other")]
    public void Validate_RequiresValidGender(string? badGender)
    {
        var input = ValidInput() with { Gender = badGender };
        Assert.Throws<AppException>(() => UserProfileValidator.Validate(input));
    }
}
