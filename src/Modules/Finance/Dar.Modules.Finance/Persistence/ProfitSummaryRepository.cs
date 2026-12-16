using Dar.Modules.Finance.Contracts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>The month's expense and payroll figures behind the profit summary. SQL is the legacy statements, unchanged.</summary>
public sealed class ProfitSummaryRepository(NpgsqlDataSource dataSource)
{
    /// <summary>Advertising cost per circle for the days of the month the campaigns cover.</summary>
    public async Task<List<(Guid CircleId, string CircleName, decimal Amount)>> AdvertisingByCircleAsync(
        DateOnly from, DateOnly to, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("""
            SELECT a.circle_id, c.name, SUM(a.daily_cost * period_calc.overlap_days)
            FROM advertising_expenses a JOIN circles c ON c.id=a.circle_id
            CROSS JOIN LATERAL (
                SELECT GREATEST(0, LEAST(a.start_date + (a.days_count - 1), @to - 1) - GREATEST(a.start_date, @from) + 1) AS overlap_days
            ) period_calc
            WHERE a.start_date<@to AND (a.start_date + a.days_count - 1)>=@from
              AND a.is_trashed=FALSE AND c.is_trashed=FALSE
            GROUP BY a.circle_id, c.name;
            """);
        Bind(cmd, from, to);
        var rows = new List<(Guid, string, decimal)>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) rows.Add((reader.GetGuid(0), reader.GetString(1), reader.GetDecimal(2)));
        return rows;
    }

    /// <summary>Operating expenses of the month; the circle is null for an expense not tied to a circle.</summary>
    public async Task<List<(Guid? CircleId, string? CircleName, decimal Amount)>> OperatingExpensesAsync(
        DateOnly from, DateOnly to, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("""
            SELECT o.circle_id, c.name, SUM(o.amount) FROM operating_expenses o
            LEFT JOIN circles c ON c.id=o.circle_id
            WHERE o.expense_date>=@from AND o.expense_date<@to AND o.is_trashed=FALSE
              AND (o.circle_id IS NULL OR c.is_trashed=FALSE)
            GROUP BY o.circle_id, c.name;
            """);
        Bind(cmd, from, to);
        var rows = new List<(Guid?, string?, decimal)>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
            rows.Add((reader.IsDBNull(0) ? null : reader.GetGuid(0), reader.IsDBNull(1) ? null : reader.GetString(1), reader.GetDecimal(2)));
        return rows;
    }

    /// <summary>Scheduled sessions already in the past (this month) that have no teacher attendance row.</summary>
    public async Task<int> UnmarkedPastSessionsAsync(DateOnly from, DateOnly to, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("""
            SELECT COUNT(*)
            FROM circle_schedule_slots ss
            JOIN circles c ON c.id = ss.circle_id AND c.is_trashed = FALSE AND c.is_active = TRUE
            CROSS JOIN LATERAL generate_series(@from::date, LEAST(@to::date - 1, (now() AT TIME ZONE 'Africa/Cairo')::date), interval '1 day') AS day
            WHERE ss.is_trashed = FALSE AND ss.is_active = TRUE
              AND day::date >= c.starts_on
              AND EXTRACT(DOW FROM day)::int = ss.day_of_week
              AND (day::timestamp + ss.starts_at) AT TIME ZONE 'Africa/Cairo' <= now()
              AND NOT EXISTS (
                  SELECT 1 FROM teacher_attendance ta
                  WHERE ta.schedule_slot_id = ss.id AND ta.session_date = day::date AND ta.is_trashed = FALSE
              );
            """);
        Bind(cmd, from, to);
        return Convert.ToInt32(await cmd.ExecuteScalarAsync(ct) ?? 0, System.Globalization.CultureInfo.InvariantCulture);
    }

    public async Task<List<TeacherPayRow>> TeacherPayAsync(DateOnly from, DateOnly to, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("""
            SELECT ta.teacher_id, t.full_name,
                   COUNT(*) FILTER (WHERE ta.status='present') AS sessions,
                   COALESCE(SUM(ta.duration_minutes) FILTER (WHERE ta.status='present'), 0) AS minutes,
                   COALESCE(SUM(ta.payable_amount) FILTER (WHERE ta.status='present'), 0) AS payable
            FROM teacher_attendance ta
            JOIN teachers t ON t.id=ta.teacher_id
            JOIN circles c ON c.id=ta.circle_id
            WHERE ta.session_date>=@from AND ta.session_date<@to AND ta.is_trashed=FALSE AND c.is_trashed=FALSE
            GROUP BY ta.teacher_id, t.full_name;
            """);
        Bind(cmd, from, to);
        var rows = new List<TeacherPayRow>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
            rows.Add(new TeacherPayRow(reader.GetGuid(0), reader.GetString(1), (int)reader.GetInt64(2), reader.GetDecimal(3), reader.GetDecimal(4)));
        return rows;
    }

    public async Task<List<(Guid CircleId, decimal Payable)>> TeacherPayByCircleAsync(DateOnly from, DateOnly to, CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("""
            SELECT ta.circle_id, COALESCE(SUM(ta.payable_amount) FILTER (WHERE ta.status='present'), 0)
            FROM teacher_attendance ta JOIN circles c ON c.id=ta.circle_id
            WHERE ta.session_date>=@from AND ta.session_date<@to AND ta.is_trashed=FALSE AND c.is_trashed=FALSE
            GROUP BY ta.circle_id;
            """);
        Bind(cmd, from, to);
        var rows = new List<(Guid, decimal)>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) rows.Add((reader.GetGuid(0), reader.GetDecimal(1)));
        return rows;
    }

    private static void Bind(NpgsqlCommand cmd, DateOnly from, DateOnly to)
    {
        cmd.Parameters.AddWithValue("from", from);
        cmd.Parameters.AddWithValue("to", to);
    }
}
