using Dar.Common.Media;

namespace Dar.UnitTests.Media;

public sealed class MediaRootPolicyTests
{
    private static readonly string Base = Path.GetFullPath(Path.Combine(Path.DirectorySeparatorChar.ToString(), "srv"));
    private static readonly string Temp = Path.Combine(Base, "scratch");
    private static readonly string App = Path.Combine(Base, "app");

    private static string? Find(string? configured, string resolved) =>
        MediaRootPolicy.FindProblem(configured, resolved, Temp, App);

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public void Unset_root_is_not_durable(string? configured) =>
        Assert.NotNull(Find(configured, Path.Combine(Temp, "dar-media")));

    [Fact]
    public void Root_under_temp_or_application_directory_is_not_durable()
    {
        Assert.NotNull(Find("x", Temp));
        Assert.NotNull(Find("x", Path.Combine(Temp, "media")));
        Assert.NotNull(Find("x", Path.Combine(App, "media")));
    }

    [Theory]
    [InlineData("/tmp/media")]
    [InlineData("/var/tmp/media")]
    [InlineData("/dev/shm/media")]
    public void Well_known_temporary_locations_are_not_durable(string root) =>
        Assert.NotNull(Find(root, root));

    [Fact]
    public void Persistent_root_is_accepted()
    {
        var root = Path.Combine(Base, "media");
        Assert.Null(Find(root, root));
        // A sibling that only shares a name prefix with the temporary directory is fine.
        Assert.Null(Find("x", Temp + "-keep"));
    }
}
