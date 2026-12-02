using Dar.Common.Audit;

namespace Dar.UnitTests.Auditing;

/// <summary>What the audit screen shows: secrets hidden always, money fields only with finance.read.</summary>
public sealed class AuditJsonViewTests
{
    private const string Row = """{"fullName":"Ali","accountPassword":"s3cret","hourlyRate":50,"nested":{"amount":10,"note":"n"}}""";

    [Fact]
    public void Secrets_are_hidden_even_for_a_finance_reader()
    {
        var view = AuditJsonView.ForReader(Row, financeVisible: true)!.Value;
        Assert.Equal("Ali", view.GetProperty("fullName").GetString());
        Assert.Equal(AuditRedaction.Hidden, view.GetProperty("accountPassword").GetString());
        Assert.Equal(50, view.GetProperty("hourlyRate").GetInt32());
        Assert.Equal(10, view.GetProperty("nested").GetProperty("amount").GetInt32());
    }

    [Fact]
    public void Money_fields_are_blanked_at_any_depth_without_finance_read()
    {
        var view = AuditJsonView.ForReader(Row, financeVisible: false)!.Value;
        Assert.Equal("Ali", view.GetProperty("fullName").GetString());
        Assert.Equal(System.Text.Json.JsonValueKind.Null, view.GetProperty("hourlyRate").ValueKind);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, view.GetProperty("nested").GetProperty("amount").ValueKind);
        Assert.Equal("n", view.GetProperty("nested").GetProperty("note").GetString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Empty_columns_stay_null(string? stored)
    {
        Assert.Null(AuditJsonView.ForReader(stored, financeVisible: true));
        Assert.Null(AuditJsonView.ForReader(stored, financeVisible: false));
    }
}
