using Dar.Common.Accounts;
using Dar.Common.Enrollments;
using Npgsql;

namespace Dar.IntegrationTests.Accounts;

/// <summary>Characterizes the enrollment status history (audit rows) moved out of the legacy host. Every test rolls back.</summary>
public sealed class EnrollmentStatusEventsTests
{
    private static async Task<(NpgsqlConnection Conn, NpgsqlTransaction Tx, Guid Actor)?> OpenAsync(NpgsqlDataSource db)
    {
        var conn = await db.OpenConnectionAsync();
        var tx = await conn.BeginTransactionAsync();
        var actor = await LinkedAccounts.CreateAsync(conn, tx, "zz_status_events_" + Guid.NewGuid().ToString("N")[..8], "ZZ", "secret1", []);
        return (conn, tx, actor);
    }

    [Fact]
    public async Task A_paused_enrollment_without_history_gets_a_baseline_and_a_pause_event()
    {
        var connection = IntegrationDatabase.Require();
        if (string.IsNullOrWhiteSpace(connection)) return;
        await using var db = NpgsqlDataSource.Create(connection);
        var (conn, tx, actor) = (await OpenAsync(db))!.Value;
        await using var _ = conn; await using var __ = tx;
        var enrollment = Guid.NewGuid();

        await EnrollmentStatusEvents.EnsureBaselineAsync(conn, tx, enrollment, new DateOnly(2026, 1, 5), "paused", actor, default);
        await EnrollmentStatusEvents.EnsureBaselineAsync(conn, tx, enrollment, new DateOnly(2026, 1, 5), "paused", actor, default);

        await using var count = new NpgsqlCommand("SELECT count(*) FROM audit_log WHERE entity_type='enrollment' AND entity_id=@id", conn, tx);
        count.Parameters.AddWithValue("id", enrollment);
        Assert.Equal(2L, await count.ExecuteScalarAsync());
        Assert.Equal(DateOnly.FromDateTime(DateTime.Today), await EnrollmentStatusEvents.LatestDateAsync(conn, tx, enrollment, default));
        await tx.RollbackAsync();
    }

    [Fact]
    public async Task The_latest_date_is_the_newest_effective_date_and_null_without_events()
    {
        var connection = IntegrationDatabase.Require();
        if (string.IsNullOrWhiteSpace(connection)) return;
        await using var db = NpgsqlDataSource.Create(connection);
        var (conn, tx, actor) = (await OpenAsync(db))!.Value;
        await using var _ = conn; await using var __ = tx;
        var enrollment = Guid.NewGuid();
        Assert.Null(await EnrollmentStatusEvents.LatestDateAsync(conn, tx, enrollment, default));

        await EnrollmentStatusEvents.InsertAsync(conn, tx, enrollment, "enrollment.status.baseline", "active", new DateOnly(2026, 1, 5), " start ", actor, default);
        await EnrollmentStatusEvents.InsertAsync(conn, tx, enrollment, "enrollment.end", "ended", new DateOnly(2026, 3, 1), "end", actor, default);

        Assert.Equal(new DateOnly(2026, 3, 1), await EnrollmentStatusEvents.LatestDateAsync(conn, tx, enrollment, default));
        await tx.RollbackAsync();
    }
}
