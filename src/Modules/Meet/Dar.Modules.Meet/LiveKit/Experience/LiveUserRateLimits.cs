using System.Threading.RateLimiting;
using Microsoft.Extensions.Configuration;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>
/// What one person may do in a minute. The per-address limit cannot tell a class behind one
/// address from one account sending as fast as it can; this one counts by seat, after the
/// caller is known.
/// </summary>
public sealed class LiveUserRateLimits(IConfiguration configuration) : IDisposable
{
    /// <summary>Ten saves a second: far above anyone drawing by hand.</summary>
    public const int DefaultBoardWritesPerMinute = 600;
    public const int DefaultBoardReadsPerMinute = 600;
    public const int DefaultChatPerMinute = 30;
    public const int DefaultStateReadsPerMinute = 120;
    public const int DefaultStateWritesPerMinute = 120;
    public const int DefaultCommandsPerMinute = 60;
    public const int DefaultAssetUploadsPerMinute = 20;
    public const int DefaultAssetReadsPerMinute = 300;

    private readonly PartitionedRateLimiter<Guid> writes =
        Create(configuration, "BoardWritesPerUserPerMinute", DefaultBoardWritesPerMinute);
    private readonly PartitionedRateLimiter<Guid> reads =
        Create(configuration, "BoardReadsPerUserPerMinute", DefaultBoardReadsPerMinute);
    private readonly PartitionedRateLimiter<Guid> chat =
        Create(configuration, "ChatPerUserPerMinute", DefaultChatPerMinute);
    private readonly PartitionedRateLimiter<Guid> stateReads =
        Create(configuration, "StateReadsPerUserPerMinute", DefaultStateReadsPerMinute);
    private readonly PartitionedRateLimiter<Guid> stateWrites =
        Create(configuration, "StateWritesPerUserPerMinute", DefaultStateWritesPerMinute);
    private readonly PartitionedRateLimiter<Guid> commands =
        Create(configuration, "CommandsPerUserPerMinute", DefaultCommandsPerMinute);
    private readonly PartitionedRateLimiter<Guid> assetUploads =
        Create(configuration, "AssetUploadsPerUserPerMinute", DefaultAssetUploadsPerMinute);
    private readonly PartitionedRateLimiter<Guid> assetReads =
        Create(configuration, "AssetReadsPerUserPerMinute", DefaultAssetReadsPerMinute);

    public bool TryWriteBoard(Guid user) => Try(writes, user);
    public bool TryReadBoard(Guid user) => Try(reads, user);
    public bool TryChat(Guid user) => Try(chat, user);
    public bool TryReadState(Guid user) => Try(stateReads, user);
    public bool TryWriteState(Guid user) => Try(stateWrites, user);
    public bool TryCommand(Guid user) => Try(commands, user);
    public bool TryUploadAsset(Guid user) => Try(assetUploads, user);
    public bool TryReadAsset(Guid user) => Try(assetReads, user);

    public static IResult Refused() => Results.Json(
        new { message = "طلبات كثيرة في وقت قصير. انتظر قليلًا ثم حاول مرة أخرى." },
        statusCode: StatusCodes.Status429TooManyRequests);

    public void Dispose()
    {
        writes.Dispose();
        reads.Dispose();
        chat.Dispose();
        stateReads.Dispose();
        stateWrites.Dispose();
        commands.Dispose();
        assetUploads.Dispose();
        assetReads.Dispose();
    }

    private static bool Try(PartitionedRateLimiter<Guid> limiter, Guid user)
    {
        using var lease = limiter.AttemptAcquire(user);
        return lease.IsAcquired;
    }

    private static PartitionedRateLimiter<Guid> Create(IConfiguration configuration, string key, int fallback)
    {
        var permits = configuration.GetValue<int?>($"Meet:LiveRateLimit:{key}") ?? fallback;
        return PartitionedRateLimiter.Create<Guid, Guid>(user => RateLimitPartition.GetFixedWindowLimiter(
            user, _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0,
            }));
    }
}
