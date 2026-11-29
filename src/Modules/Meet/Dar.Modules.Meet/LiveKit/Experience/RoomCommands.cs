namespace Dar.Modules.Meet.LiveKit;

/// <summary>A "/word" typed in the chat. Add a command by adding one entry to the registry.</summary>
public sealed record RoomCommand(
    string Name, bool HostOnly, Func<RoomHostActions, RoomCaller, CancellationToken, Task> Run);

public static class RoomCommands
{
    private static readonly RoomCommand[] All =
    [
        new("clear", true, (actions, caller, ct) => actions.ClearChatAsync(caller.Room, caller.Seat.DisplayName, ct)),
        new("lock-chat", true, (actions, caller, ct) => actions.ChangeAsync(caller.Room, new RoomStateChange(ChatLocked: true), ct)),
        new("unlock-chat", true, (actions, caller, ct) => actions.ChangeAsync(caller.Room, new RoomStateChange(ChatLocked: false), ct)),
    ];

    public static RoomCommand? Find(string? name) =>
        All.FirstOrDefault(command => string.Equals(command.Name, name?.Trim().TrimStart('/'), StringComparison.OrdinalIgnoreCase));
}
