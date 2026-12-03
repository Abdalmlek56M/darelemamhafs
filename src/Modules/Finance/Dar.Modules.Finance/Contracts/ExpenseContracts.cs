namespace Dar.Modules.Finance.Contracts;

/// <summary>Body of POST and PUT /api/operating-expenses. A null circle is a school-wide expense.</summary>
public sealed record OperatingExpenseWriteRequest(DateOnly ExpenseDate, string Category, string Description, decimal Amount, Guid? CircleId, string? Note);

/// <summary>One operating expense of the month (GET /api/operating-expenses).</summary>
public sealed record OperatingExpenseRow(
    Guid Id, DateOnly ExpenseDate, string Category, string Description, decimal Amount, Guid? CircleId, string? CircleName,
    string? Note, DateTimeOffset CreatedAt);

public sealed record CreatedOperatingExpense(Guid Id, DateTimeOffset CreatedAt);

public sealed record UpdatedOperatingExpense(Guid Id, bool Updated);

/// <summary>Body of POST and PUT /api/advertising-expenses: a daily cost over a run of days (1 to 3650) in one circle.</summary>
public sealed record AdvertisingExpenseWriteRequest(Guid CircleId, string? Platform, DateOnly StartDate, int DaysCount, decimal DailyCost, string? Note);

/// <summary>One advertising run overlapping the month, with the days and the amount that fall inside it.</summary>
public sealed record AdvertisingExpenseRow(
    Guid Id, Guid CircleId, string CircleName, string? Platform, DateOnly StartDate, int DaysCount, decimal DailyCost, decimal TotalAmount,
    int OverlapDays, decimal MonthAmount, string? Note, DateTimeOffset CreatedAt);

/// <summary>The run a POST created. The total needs finance.read.</summary>
public sealed record CreatedAdvertisingExpense(Guid Id, decimal? TotalAmount);

public sealed record UpdatedAdvertisingExpense(
    Guid Id, Guid CircleId, string? Platform, DateOnly StartDate, int DaysCount, decimal DailyCost, decimal TotalAmount, string? Note);
