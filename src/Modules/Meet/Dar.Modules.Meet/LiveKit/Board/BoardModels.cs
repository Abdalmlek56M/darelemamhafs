using System.Text.Json;

namespace Dar.Modules.Meet.LiveKit;

/// <summary>One change to the board: put (add, move, restore) or delete one object.</summary>
public sealed record BoardOperation(string? Op, string? Id, string? Layer = null, JsonElement? Data = null);

public sealed record BoardOperationsRequest(IReadOnlyList<BoardOperation>? Ops);

public sealed record BoardObject(
    string Id, string Layer, JsonElement Data, Guid Author, long Position, bool Deleted);

/// <summary>The objects changed after a revision, or after applying one batch.</summary>
public sealed record BoardChanges(long Rev, IReadOnlyList<BoardObject> Objects);
