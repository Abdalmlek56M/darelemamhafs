namespace Dar.Modules.Finance.Contracts;

/// <summary>One teacher's attendance totals for the month (read model, before rounding).</summary>
public sealed record TeacherPayRow(Guid TeacherId, string TeacherName, int Sessions, decimal Minutes, decimal Payable);

public sealed record ProfitDashboard(
    decimal Billed, decimal Collected, decimal Balance, decimal Advertising, decimal TeacherPay,
    decimal OtherExpenses, decimal Net, int WithoutChargeCount, int UnmarkedPastSessions);

public sealed record ProfitTeacherLine(
    Guid TeacherId, string TeacherName, int Sessions, decimal Hours, decimal Payable, decimal AvgHourlyRate);

public sealed record ProfitCircleLine(
    Guid CircleId, string CircleName, decimal Billed, decimal Collected, decimal Advertising,
    decimal TeacherPay, decimal LinkedExpenses, int Uncharged, decimal Net);

/// <summary>The server-authoritative profit figures: dashboard, per-teacher pay and per-circle profit.</summary>
public sealed record ProfitSummaryResponse(
    string Month, ProfitDashboard Dashboard, IReadOnlyList<ProfitTeacherLine> Teachers, IReadOnlyList<ProfitCircleLine> Circles);
