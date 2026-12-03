using Dar.Common.Domain;
using Microsoft.AspNetCore.Http;

namespace Dar.UnitTests.Finance;

public sealed class IdempotencyKeyTests
{
    [Theory]
    [InlineData("abc-123", "abc-123")]
    [InlineData("  padded  ", "padded")]
    [InlineData("a", "a")]
    public void A_usable_key_is_trimmed(string raw, string expected) => Assert.Equal(expected, IdempotencyKey.Normalize(raw));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("    ")]
    public void A_blank_key_counts_as_no_key(string? raw) => Assert.Null(IdempotencyKey.Normalize(raw));

    [Fact]
    public void The_longest_key_is_128_characters_and_one_more_is_refused()
    {
        Assert.Equal(new string('k', 128), IdempotencyKey.Normalize(new string('k', 128)));
        Assert.Null(IdempotencyKey.Normalize(new string('k', 129)));
    }

    [Fact]
    public void The_key_comes_from_the_Idempotency_Key_header_and_a_missing_header_is_no_key()
    {
        var withHeader = new DefaultHttpContext();
        withHeader.Request.Headers["Idempotency-Key"] = " 7f3a ";
        Assert.Equal("7f3a", IdempotencyKey.Read(withHeader.Request));
        Assert.Null(IdempotencyKey.Read(new DefaultHttpContext().Request));
    }
}
