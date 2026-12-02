using Dar.Common.Domain;
using Dar.Modules.Finance.Contracts;

namespace Dar.Modules.Finance.Features.ProfitSummary;

/// <summary>
/// FINAL 0.3: one server-authoritative money calculation. Pure: it takes the month's ledger rows
/// and returns the dashboard, per-circle profit and per-teacher pay, so the frontend only renders.
/// </summary>
public sealed class ProfitSummaryBuilder
{
    public const string UnknownCircleName = "حلقة";

    private readonly Dictionary<Guid, CircleTotals> _circles = [];
    private decimal _billed, _collected, _uncharged, _advertising, _otherExpenses;

    public ProfitSummaryBuilder AddCollections(IEnumerable<CollectionRow> rows)
    {
        foreach (var row in rows)
        {
            var circle = Circle(row.CircleId, row.CircleName);
            _billed += row.AmountDue;
            _collected += row.PaidAmount;
            circle.Billed += row.AmountDue;
            circle.Collected += row.PaidAmount;
            if (row.ChargeId is null)
            {
                _uncharged++;
                circle.Uncharged++;
            }
        }
        return this;
    }

    public ProfitSummaryBuilder AddAdvertising(IEnumerable<(Guid CircleId, string CircleName, decimal Amount)> rows)
    {
        foreach (var (circleId, name, amount) in rows)
        {
            _advertising += amount;
            Circle(circleId, name).Advertising += amount;
        }
        return this;
    }

    public ProfitSummaryBuilder AddOperatingExpenses(IEnumerable<(Guid? CircleId, string? CircleName, decimal Amount)> rows)
    {
        foreach (var (circleId, name, amount) in rows)
        {
            _otherExpenses += amount;
            if (circleId is { } id) Circle(id, name ?? UnknownCircleName).LinkedExpenses += amount;
        }
        return this;
    }

    public ProfitSummaryBuilder AddTeacherPayByCircle(IEnumerable<(Guid CircleId, decimal Payable)> rows)
    {
        foreach (var (circleId, payable) in rows) Circle(circleId, UnknownCircleName).TeacherPay += payable;
        return this;
    }

    public ProfitSummaryResponse Build(string month, IReadOnlyCollection<TeacherPayRow> teacherRows, int unmarkedPastSessions)
    {
        var teacherPay = teacherRows.Sum(row => row.Payable);
        var circles = _circles.Values.Select(ToLine)
            .OrderByDescending(row => row.Net)
            .ThenBy(row => row.CircleName, StringComparer.Ordinal)
            .ToArray();
        var dashboard = new ProfitDashboard(
            Money.RoundCurrency(_billed),
            Money.RoundCurrency(_collected),
            Money.RoundCurrency(_billed - _collected),
            Money.RoundCurrency(_advertising),
            Money.RoundCurrency(teacherPay),
            Money.RoundCurrency(_otherExpenses),
            Money.RoundCurrency(_billed - _advertising - teacherPay - _otherExpenses),
            (int)_uncharged,
            unmarkedPastSessions);
        var teachers = teacherRows.Select(ToLine).OrderByDescending(row => row.Payable).ToArray();
        return new ProfitSummaryResponse(month, dashboard, teachers, circles);
    }

    private CircleTotals Circle(Guid id, string name) =>
        _circles.TryGetValue(id, out var row) ? row : _circles[id] = new CircleTotals(id, name);

    private static ProfitCircleLine ToLine(CircleTotals row) => new(
        row.CircleId, row.CircleName,
        Money.RoundCurrency(row.Billed), Money.RoundCurrency(row.Collected), Money.RoundCurrency(row.Advertising),
        Money.RoundCurrency(row.TeacherPay), Money.RoundCurrency(row.LinkedExpenses), row.Uncharged,
        Money.RoundCurrency(row.Billed - row.Advertising - row.TeacherPay - row.LinkedExpenses));

    private static ProfitTeacherLine ToLine(TeacherPayRow row) => new(
        row.TeacherId, row.TeacherName, row.Sessions, Math.Round(row.Minutes / 60m, 2),
        Money.RoundCurrency(row.Payable),
        row.Minutes == 0 ? 0m : Math.Round(row.Payable / (row.Minutes / 60m), 2));

    private sealed class CircleTotals(Guid circleId, string circleName)
    {
        public Guid CircleId { get; } = circleId;
        public string CircleName { get; } = circleName;
        public decimal Billed, Collected, Advertising, TeacherPay, LinkedExpenses;
        public int Uncharged;
    }
}
