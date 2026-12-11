namespace Dar.Common.Assistant;

/// <summary>A small per-key daily allowance (key = visitor address) kept in memory. One address can never use up the shared
/// public allowance of the assistant. The day rolls over at Cairo midnight; a restart only resets the counters.</summary>
public sealed class DailyCap(int limit)
{
    private const int MaxKeys = 50_000;
    private readonly Dictionary<string, int> _counts = new();
    private readonly object _gate = new();
    private string _day = "";

    public bool Allow(string key, DateTimeOffset now)
    {
        var day = now.ToOffset(TimeSpan.FromHours(2)).ToString("yyyy-MM-dd", global::System.Globalization.CultureInfo.InvariantCulture);
        lock (_gate)
        {
            if (day != _day) { _counts.Clear(); _day = day; }
            if (!_counts.TryGetValue(key, out var used)) used = 0;
            if (used >= limit) return false;
            // Memory guard: a flood of distinct addresses cannot grow the table without bound; new keys are refused when it is full.
            if (used == 0 && _counts.Count >= MaxKeys) return false;
            _counts[key] = used + 1;
            return true;
        }
    }
}
