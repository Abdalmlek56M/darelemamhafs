using Npgsql;

namespace Dar.IntegrationTests.Finance;

/// <summary>The rows the finance integration tests need: an actor, a teacher, a circle, a student, an enrollment and one open charge.</summary>
internal static class FinanceTestData
{
    public static readonly Guid ActorId = Guid.Parse("7b000000-0000-4000-8000-0000000f1a01");

    internal sealed record Seed(Guid EnrollmentId, Guid ChargeId);

    public static async Task<Seed> SeedAsync(NpgsqlDataSource db, decimal due)
    {
        var tag = Guid.NewGuid().ToString("N")[..10];
        var (teacher, circle, student, enrollment, charge) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await using var command = db.CreateCommand("""
            INSERT INTO app_users(id, username, display_name, password_hash) VALUES (@actor, 'zz_fin_actor', 'ZZ finance actor', 'not-a-real-hash') ON CONFLICT (id) DO NOTHING;
            INSERT INTO teachers(id, teacher_code, full_name, status, hourly_rate) VALUES (@teacher, @tcode, 'ZZ-TEST teacher', 'active', 60);
            INSERT INTO circles(id, circle_code, name, teacher_id, monthly_fee, is_active, starts_on) VALUES (@circle, @ccode, 'ZZ-TEST circle', @teacher, 0, TRUE, DATE '2030-01-01');
            INSERT INTO students(id, student_code, full_name, joined_on, status) VALUES (@student, @scode, 'ZZ-TEST student', DATE '2030-01-01', 'active');
            INSERT INTO circle_enrollments(id, student_id, circle_id, starts_on, agreed_monthly_fee, status) VALUES (@enrollment, @student, @circle, DATE '2030-01-01', @due, 'active');
            INSERT INTO monthly_charges(id, enrollment_id, billing_month, amount_due) VALUES (@charge, @enrollment, DATE '2031-02-01', @due);
            """);
        foreach (var (name, value) in new (string, object)[] { ("actor", ActorId), ("teacher", teacher), ("circle", circle), ("student", student), ("enrollment", enrollment), ("charge", charge),
                                                                ("tcode", "TF-" + tag), ("ccode", "CF-" + tag), ("scode", "SF-" + tag), ("due", due) })
            command.Parameters.AddWithValue(name, value);
        await command.ExecuteNonQueryAsync();
        return new Seed(enrollment, charge);
    }
}
