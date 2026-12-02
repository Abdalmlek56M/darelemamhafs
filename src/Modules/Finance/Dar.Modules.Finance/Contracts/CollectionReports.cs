using System.Text.Json;

namespace Dar.Modules.Finance.Contracts;

public sealed record CollectionReportSummary(
    Guid Id, string Title, DateOnly BillingMonth, DateTimeOffset CreatedAt, Guid? SavedBy);

/// <summary>A saved report with the frozen snapshot of the collection sheet it was made from.</summary>
public sealed record CollectionReportDetail(
    Guid Id, string Title, DateOnly BillingMonth, JsonElement Snapshot, DateTimeOffset CreatedAt);
