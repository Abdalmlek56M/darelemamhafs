using System.Text;
using Dar.Common.Assistant;

namespace Dar.UnitTests.Assistant;

public class AssistantSignerTests
{
    // Same vector as the assistant side (tests/integration/embed.mjs signs with the identical algorithm).
    [Fact]
    public void Signature_matches_the_assistant_side_vector()
    {
        var sig = AssistantSigner.Sign("unit-test-secret-unit-test-secret-1234", "1796000000", "nonce-0123456789ab",
            "POST", "/embed/ask", Encoding.UTF8.GetBytes("{\"question\":\"س\"}"));
        Assert.Equal("4617438dda45403f97fdab1e6327fed5f318ceae0963a95555873ce648e3004a", sig);
    }

    [Fact]
    public void Changing_the_body_changes_the_signature()
    {
        var a = AssistantSigner.Sign("s".PadRight(32, 'x'), "1", "n", "POST", "/embed/ask", Encoding.UTF8.GetBytes("a"));
        var b = AssistantSigner.Sign("s".PadRight(32, 'x'), "1", "n", "POST", "/embed/ask", Encoding.UTF8.GetBytes("b"));
        Assert.NotEqual(a, b);
    }
}
