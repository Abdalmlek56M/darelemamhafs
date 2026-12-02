using System.Text;
using System.Text.Json;

namespace Dar.Common.Audit;

/// <summary>
/// One place that decides what may be kept in, or shown from, the audit trail.
/// Saving: only fields on a nested allow list are kept (a new field stays hidden until added here).
/// Showing and exporting: secret-looking fields are hidden even in rows saved before this rule,
/// and the old text form of the saved request is opened so the finance filter can see inside it.
/// </summary>
public static class AuditRedaction
{
    public const string Hidden = "[محجوب]";

    private static readonly string[] SecretParts =
        ["password", "passwd", "passphrase", "secret", "token", "pepper", "apikey", "privatekey", "credential", "dataurl", "hash"];

    // Fields whose text value may itself be JSON (the old audit format stored the whole request as text).
    private static readonly HashSet<string> EmbeddedJsonFields = new(StringComparer.Ordinal) { "request", "payload" };

    // Names are compared lower-case without "_" and "-".
    private static readonly HashSet<string> RequestFields = new(StringComparer.Ordinal)
    {
        "username", "displayname", "isactive", "permissioncodes", "teacherid", "islocked", "lockreason", "gender",
        "scopecircleids", "scopeteacherids", "studentcode", "fullname", "ageyears", "phone", "guardianname",
        "guardianphone", "joinedon", "status", "notes", "guardiangender", "accountusername", "effectiveon",
        "notetext", "teachercode", "hourlyrate", "circlecode", "name", "monthlyfee", "scheduletext", "startson",
        "circletype", "ischildren", "studentid", "circleid", "agreedmonthlyfee", "allowclosedcircle", "endson",
        "reason", "dayofweek", "startsat", "durationminutes", "slots", "scheduleslotid", "sessiondate", "note",
        "enrollmentid", "allowhistoricalentry", "platform", "startdate", "dayscount", "dailycost", "expensedate",
        "category", "description", "amount", "monthlychargeid", "amountdue", "billingmonth", "paidat", "method",
        "reference", "title", "brandname", "clearlogo", "facebookurl", "tiktokurl", "whatsappurl",
        "trashretentiondays", "whatsapptemplateabsence", "whatsapptemplateunpaid",
        "whatsapptemplateteacherfollowup", "whatsapptemplatestudentfollowup", "teachernotesbanner",
        "teachernotesbanneractive", "entitytype", "entityid", "scopes", "month", "approve", "date", "payload",
        "studentids", "students"
    };

    private static readonly HashSet<string> FinancialFields = new(StringComparer.Ordinal)
    {
        "amount", "amountdue", "amountpaid", "paidamount", "balance", "hourlyrate", "hourlyratesnapshot",
        "payableamount", "payabletotal", "monthlyfee", "agreedmonthlyfee", "currentmonthdue", "currentmonthpaid",
        "currentmonthpaymentstatus", "paymentstatus", "paymentmethod", "dailycost", "totalamount", "monthamount", "totaldue", "totalpaid", "totalbalance",
        "expenseamount", "advertisingcost", "teacherpay", "teacherpayable", "rate", "fee", "cost",
        "receiptdata", "receiptfilename", "receiptcontenttype", "receiptuploadedat"
    };

    private static string Normalize(string name) =>
        name.ToLowerInvariant().Replace("_", string.Empty, StringComparison.Ordinal).Replace("-", string.Empty, StringComparison.Ordinal);

    public static bool IsFinancialField(string name) => FinancialFields.Contains(Normalize(name));

    private static bool IsSecretField(string normalized) =>
        normalized == "otp" || normalized.StartsWith("otp", StringComparison.Ordinal) || normalized.EndsWith("otp", StringComparison.Ordinal) ||
        SecretParts.Any(part => normalized.Contains(part, StringComparison.Ordinal));

    /// <summary>The request body as it may be kept in the audit row: valid JSON, allow-listed fields only.</summary>
    public static string RequestPayload(string body)
    {
        try { return Rewrite(body, allowListOnly: true); }
        catch (Exception ex) when (ex is JsonException or ArgumentException or InvalidOperationException)
        {
            return JsonSerializer.Serialize("[تعذر قراءة محتوى الطلب كـ JSON]");
        }
    }

    /// <summary>Hides secret-looking values in a stored audit or snapshot document before it is shown or exported.</summary>
    public static string? Sanitize(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return Rewrite(json, allowListOnly: false); }
        catch (Exception ex) when (ex is JsonException or ArgumentException or InvalidOperationException)
        {
            return JsonSerializer.Serialize(Hidden);
        }
    }

    /// <summary>The same document with every money field replaced by null (for readers without finance.read).</summary>
    public static string WithoutFinancialFields(string json)
    {
        using var source = JsonDocument.Parse(json);
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer)) WriteWithoutFinancial(source.RootElement, writer);
        return Encoding.UTF8.GetString(buffer.ToArray());
    }

    private static void WriteWithoutFinancial(JsonElement value, Utf8JsonWriter writer)
    {
        switch (value.ValueKind)
        {
            case JsonValueKind.Object:
                writer.WriteStartObject();
                foreach (var property in value.EnumerateObject())
                {
                    writer.WritePropertyName(property.Name);
                    if (IsFinancialField(property.Name)) writer.WriteNullValue();
                    else WriteWithoutFinancial(property.Value, writer);
                }
                writer.WriteEndObject();
                break;
            case JsonValueKind.Array:
                writer.WriteStartArray();
                foreach (var item in value.EnumerateArray()) WriteWithoutFinancial(item, writer);
                writer.WriteEndArray();
                break;
            default:
                value.WriteTo(writer);
                break;
        }
    }

    private static string Rewrite(string json, bool allowListOnly)
    {
        using var source = JsonDocument.Parse(json);
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            if (allowListOnly && source.RootElement.ValueKind != JsonValueKind.Object && source.RootElement.ValueKind != JsonValueKind.Array)
                writer.WriteStringValue(Hidden);
            else WriteSafe(source.RootElement, writer, allowListOnly, null);
        }
        return Encoding.UTF8.GetString(buffer.ToArray());
    }

    private static void WriteSafe(JsonElement value, Utf8JsonWriter writer, bool allowListOnly, string? key)
    {
        switch (value.ValueKind)
        {
            case JsonValueKind.Object:
                writer.WriteStartObject();
                foreach (var property in value.EnumerateObject())
                {
                    var name = Normalize(property.Name);
                    writer.WritePropertyName(property.Name);
                    if (IsSecretField(name) || (allowListOnly && !RequestFields.Contains(name)))
                    {
                        if (property.Value.ValueKind == JsonValueKind.Null) writer.WriteNullValue();
                        else writer.WriteStringValue(Hidden);
                    }
                    else WriteSafe(property.Value, writer, allowListOnly, name);
                }
                writer.WriteEndObject();
                break;
            case JsonValueKind.Array:
                writer.WriteStartArray();
                foreach (var item in value.EnumerateArray()) WriteSafe(item, writer, allowListOnly, key);
                writer.WriteEndArray();
                break;
            case JsonValueKind.String when key is not null && EmbeddedJsonFields.Contains(key):
                WriteEmbedded(value.GetString() ?? string.Empty, writer);
                break;
            default:
                value.WriteTo(writer);
                break;
        }
    }

    // A request kept as text (old rows) or a payload that is itself JSON text: open it and clean it
    // with the allow list. Text that looks like JSON but cannot be read is hidden.
    private static void WriteEmbedded(string text, Utf8JsonWriter writer)
    {
        var trimmed = text.TrimStart();
        if (trimmed.Length == 0 || (trimmed[0] != '{' && trimmed[0] != '['))
        {
            writer.WriteStringValue(text);
            return;
        }
        try
        {
            using var inner = JsonDocument.Parse(text);
            WriteSafe(inner.RootElement, writer, allowListOnly: true, null);
        }
        catch (JsonException)
        {
            writer.WriteStringValue(Hidden);
        }
    }
}
