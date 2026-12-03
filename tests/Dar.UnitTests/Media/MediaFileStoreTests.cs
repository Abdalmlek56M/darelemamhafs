using System.Security.Cryptography;
using Dar.Common.Media;

namespace Dar.UnitTests.Media;

/// <summary>The shared media store: files are named after the SHA-256 of their bytes, a repeat writes nothing new, a damaged file under
/// a name is replaced, a stored file always hashes to its name, and no path can leave the root.</summary>
public sealed class MediaFileStoreTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "dar-media-test-" + Guid.NewGuid().ToString("N"));
    private readonly MediaFileStore _store;

    public MediaFileStoreTests() => _store = new MediaFileStore(new MediaOptions { RootPath = _root });

    public void Dispose()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }

    private static byte[] Png(int seed) => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, (byte)seed, 1, 2, 3, 4, 5];

    private static string Sha(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

    [Fact]
    public async Task A_receipt_is_stored_under_the_hash_of_its_bytes()
    {
        var bytes = Png(1);
        var saved = await _store.SaveReceiptAsync(bytes, "image/png");
        Assert.Equal($"receipts/{Sha(bytes)[..2]}/{Sha(bytes)}.png", saved.RelativePath);
        Assert.Equal(bytes.Length, saved.SizeBytes);
        Assert.Equal(bytes, await _store.ReadAsync(saved.RelativePath));
    }

    [Fact]
    public async Task Saving_the_same_bytes_again_gives_the_same_path_and_one_file()
    {
        var first = await _store.SaveLogoAsync(Png(2), "image/png");
        var again = await _store.SaveLogoAsync(Png(2), "image/png");
        Assert.Equal(first.RelativePath, again.RelativePath);
        Assert.Single(Directory.GetFiles(Path.Combine(_root, "logos"), "*", SearchOption.AllDirectories));
    }

    [Fact]
    public async Task A_damaged_file_under_the_name_is_replaced_by_the_right_bytes()
    {
        var bytes = Png(3);
        var saved = await _store.SaveAvatarAsync(bytes, "image/png");
        var full = _store.GetAbsolutePath(saved.RelativePath);
        await File.WriteAllBytesAsync(full, bytes[..5]);
        await _store.SaveAvatarAsync(bytes, "image/png");
        Assert.Equal(bytes, await File.ReadAllBytesAsync(full));
    }

    [Fact]
    public async Task A_damaged_file_reads_as_missing_so_it_is_never_served()
    {
        var saved = await _store.SaveReceiptAsync(Png(6), "image/png");
        await File.WriteAllBytesAsync(_store.GetAbsolutePath(saved.RelativePath), Png(7));
        Assert.Null(await _store.ReadAsync(saved.RelativePath));
    }

    [Theory]
    [InlineData("../outside.png")]
    [InlineData("/etc/passwd")]
    [InlineData("receipts/../../x")]
    [InlineData("receipts\\..\\..\\x")]
    public async Task A_path_that_leaves_the_root_is_refused(string path) =>
        await Assert.ThrowsAsync<MediaPathTraversalException>(() => _store.ReadAsync(path));

    [Fact]
    public async Task A_file_over_the_limit_or_of_an_unknown_type_is_refused_before_anything_is_written()
    {
        var small = new MediaFileStore(new MediaOptions { RootPath = _root, MaxReceiptBytes = 8 });
        await Assert.ThrowsAsync<MediaSizeLimitExceededException>(() => small.SaveReceiptAsync(Png(4), "image/png"));
        await Assert.ThrowsAsync<MediaUnsupportedContentTypeException>(() => _store.SaveReceiptAsync(Png(5), "text/html"));
        Assert.False(Directory.Exists(Path.Combine(_root, "receipts")));
    }
}
