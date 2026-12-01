namespace Dar.IntegrationTests;

/// <summary>Needs no database: only the guard that protects non-disposable ones.</summary>
public sealed class IntegrationDatabaseGuardTests
{
    [Theory]
    [InlineData("Host=127.0.0.1;Database=dar_ci", null)]
    [InlineData("Host=localhost;Database=dar_reg_42", null)]
    [InlineData("Host=::1;Database=zz_scratch", "zz_*")]
    public void Disposable_loopback_database_is_accepted(string connectionString, string? allowList) =>
        Assert.Null(IntegrationDatabaseGuard.FindViolation(connectionString, allowList));

    [Theory]
    [InlineData("Host=db.example.invalid;Database=dar_ci", null)]
    [InlineData("Host=127.0.0.1,10.0.0.5;Database=dar_ci", null)]
    [InlineData("Database=dar_ci", null)]
    [InlineData("Host=127.0.0.1;Database=school_live", null)]
    [InlineData("Host=127.0.0.1;Database=dar_ci", "dar_reg_*")]
    [InlineData("Host=127.0.0.1", null)]
    public void Other_targets_are_refused(string connectionString, string? allowList) =>
        Assert.NotNull(IntegrationDatabaseGuard.FindViolation(connectionString, allowList));
}
