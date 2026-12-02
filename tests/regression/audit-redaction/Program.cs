using System.Text.Json;
using Dar.Modules.Identity.Infrastructure;
using DarEltahfeez.Api;

var failures = 0;
void Check(string name, bool ok)
{
    if (ok) Console.WriteLine($"PASS: {name}");
    else { failures++; Console.Error.WriteLine($"FAIL: {name}"); }
}
bool Has(string? json, string text) => json?.Contains(text, StringComparison.Ordinal) == true;

const string Secret = "S3cretValue!";

// Write side: request payload kept in the audit row.
var student = AuditRedaction.RequestPayload("{\"fullName\":\"Ali\",\"accountUsername\":\"ali1\",\"accountPassword\":\"" + Secret + "\",\"status\":\"active\"}");
Check("student account password is not stored", !Has(student, Secret));
Check("student name is still stored", Has(student, "Ali") && Has(student, "ali1"));
Check("password key in other casing is not stored", !Has(AuditRedaction.RequestPayload("{\"PassWord\":\"" + Secret + "\"}"), Secret));
Check("teacher password is not stored", !Has(AuditRedaction.RequestPayload("{\"fullName\":\"T\",\"username\":\"t1\",\"password\":\"" + Secret + "\"}"), Secret));
Check("password change fields are not stored", !Has(AuditRedaction.RequestPayload("{\"currentPassword\":\"" + Secret + "\",\"newPassword\":\"" + Secret + "2\"}"), Secret));
Check("nested secret is not stored", !Has(AuditRedaction.RequestPayload("{\"items\":[{\"name\":\"x\",\"account\":{\"pass_word\":\"" + Secret + "\"}}]}"), Secret));
Check("unknown new field is hidden (allow list)", !Has(AuditRedaction.RequestPayload("{\"fullName\":\"A\",\"brandNewSecretField\":\"" + Secret + "\"}"), Secret));
Check("token and otp values are not stored", !Has(AuditRedaction.RequestPayload("{\"turnstileToken\":\"" + Secret + "\",\"otp\":\"123456\"}"), Secret));
Check("image data is not stored", !Has(AuditRedaction.RequestPayload("{\"brandName\":\"b\",\"logoDataUrl\":\"data:image/png;base64," + Secret + "\"}"), Secret));
Check("duplicate keys do not crash and stay hidden", !Has(AuditRedaction.RequestPayload("{\"password\":\"" + Secret + "\",\"password\":\"x\"}"), Secret));
Check("broken JSON is not echoed", !Has(AuditRedaction.RequestPayload("{\"password\":\"" + Secret), Secret));
var stored = AuditRedaction.RequestPayload("{\"amount\":150.5,\"note\":\"n\"}");
Check("payload is stored as an object, not as text", stored is not null && JsonDocument.Parse(stored).RootElement.ValueKind == JsonValueKind.Object);
Check("a payload that is JSON text is opened and cleaned", !Has(AuditRedaction.RequestPayload("{\"reason\":\"r\",\"payload\":\"{\\\"password\\\":\\\"" + Secret + "\\\"}\"}"), Secret));

// Read side: rows already saved (old format: request is a JSON string).
var oldDetails = "{\"path\":\"/api/students\",\"method\":\"POST\",\"request\":\"{\\\"fullName\\\":\\\"Ali\\\",\\\"accountPassword\\\":\\\"" + Secret + "\\\",\\\"amount\\\":99}\"}";
var cleaned = AuditRedaction.Sanitize(oldDetails);
Check("old row: password hidden on read", !Has(cleaned, Secret));
Check("old row: request becomes an object", cleaned is not null && JsonDocument.Parse(cleaned).RootElement.GetProperty("request").ValueKind == JsonValueKind.Object);
Check("old row: other values kept", Has(cleaned, "Ali") && Has(cleaned, "/api/students"));
var finance = AuditRedaction.WithoutFinancialFields(cleaned!);
Check("old row: amount hidden without finance permission", !Has(finance, "99"));
Check("old row: amount kept with finance permission", Has(cleaned, "99"));
Check("old row with broken request text is hidden", !Has(AuditRedaction.Sanitize("{\"request\":\"{\\\"password\\\":\\\"" + Secret + "\"}"), Secret));
Check("snapshot columns named like secrets are hidden", !Has(AuditRedaction.Sanitize("{\"id\":\"1\",\"password_hash\":\"" + Secret + "\",\"otp_code_hash\":\"" + Secret + "\"}"), Secret));
Check("snapshot keeps ordinary columns", Has(AuditRedaction.Sanitize("{\"id\":\"1\",\"full_name\":\"Ali\"}"), "Ali"));
Check("permission codes are not mistaken for secrets", Has(AuditRedaction.Sanitize("{\"permissionCodes\":[\"users.manage\"]}"), "users.manage"));
Check("null and empty input are safe", AuditRedaction.Sanitize(null) is null && AuditRedaction.Sanitize("") is null);

// Client-written audit events (N-SEC-13): fixed fields, plain values, marked as coming from the client.
JsonElement? Details(string json) => JsonDocument.Parse(json).RootElement.Clone();
var okDetails = ClientAuditEvent.TryClean(Details("{\"mode\":\"json\",\"scope\":\"all\",\"entityId\":null}"));
Check("export details are accepted and marked as client", okDetails is not null && Has(okDetails, "\"source\":\"client\"") && Has(okDetails, "\"mode\":\"json\""));
Check("empty details are accepted", ClientAuditEvent.TryClean(null) is { } empty && Has(empty, "\"source\":\"client\""));
Check("a client cannot fake the source", ClientAuditEvent.TryClean(Details("{\"source\":\"server\"}")) is null);
Check("unknown detail fields are refused", ClientAuditEvent.TryClean(Details("{\"accountPassword\":\"x\"}")) is null);
Check("nested objects are refused", ClientAuditEvent.TryClean(Details("{\"kind\":{\"a\":1}}")) is null);
Check("arrays are refused", ClientAuditEvent.TryClean(Details("{\"kind\":[1]}")) is null);
Check("very long text is cut, not refused", ClientAuditEvent.TryClean(Details("{\"targetLabel\":\"" + new string('x', 900) + "\"}")) is { } cut && cut.Length < 400 && Has(cut, "\"source\":\"client\""));
Check("details that are not an object are refused", ClientAuditEvent.TryClean(Details("\"text\"")) is null);
Check("duplicate detail fields are refused", ClientAuditEvent.TryClean(Details("{\"kind\":\"a\",\"kind\":\"b\"}")) is null);
Check("only the known entity types are accepted", ClientAuditEvent.IsAllowedEntityType("data-export") && !ClientAuditEvent.IsAllowedEntityType("app_user") && !ClientAuditEvent.IsAllowedEntityType(null));

// Log fingerprint of an e-mail (N-SEC-12).
var logId = EmailLogId.Of(" Ali@Example.COM ");
Check("e-mail fingerprint does not contain the address", !logId.Contains("ali", StringComparison.OrdinalIgnoreCase) && !logId.Contains('@'));
Check("e-mail fingerprint ignores case and spaces", logId == EmailLogId.Of("ali@example.com"));
Check("different addresses give different fingerprints", logId != EmailLogId.Of("bob@example.com"));

Console.WriteLine($"Audit redaction regression: FAIL={failures}");
Console.WriteLine(failures == 0 ? "DAR_TEST_RESULT=PASS" : "DAR_TEST_RESULT=FAIL");
return failures == 0 ? 0 : 1;
