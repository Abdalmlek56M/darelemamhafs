using Dar.Common.Media;
using Dar.Common.Persistence;
using Dar.Modules.Finance.Features.Receipts;
using Npgsql;

namespace Dar.Modules.Finance.Persistence;

/// <summary>The statements behind a payment's receipt: the insert with the stored file's path, size and type, and the lookup for a download. SQL moved unchanged from the legacy API.</summary>
public sealed class ReceiptRepository(NpgsqlDataSource db)
{
    public async Task InsertAsync(
        NpgsqlConnection connection, NpgsqlTransaction transaction, Guid id, Guid chargeId, decimal amount, DateTimeOffset paidAt,
        string? method, string? reference, string? note, Guid? actor, string? key, string fileName, MediaFileWriteResult stored, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("INSERT INTO payments(id,monthly_charge_id,amount,paid_at,method,reference,note,recorded_by,receipt_file_name,receipt_content_type,receipt_file_path,receipt_size_bytes,receipt_uploaded_at,client_key) VALUES(@id,@charge,@amount,@date,@method,@reference,@note,@actor,@filename,@contenttype,@path,@size,now(),@key);", connection, transaction);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("charge", chargeId);
        command.Parameters.AddWithValue("amount", amount);
        command.Parameters.AddWithValue("date", paidAt);
        command.AddNullableText("method", method);
        command.AddNullableText("reference", reference);
        command.AddNullableText("note", note);
        command.Parameters.AddWithValue("actor", (object?)actor ?? DBNull.Value);
        command.Parameters.AddWithValue("filename", fileName);
        command.Parameters.AddWithValue("contenttype", stored.ContentType);
        command.Parameters.AddWithValue("path", stored.RelativePath);
        command.Parameters.AddWithValue("size", stored.SizeBytes);
        command.AddNullableText("key", key);
        await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>How the receipt of a live payment is stored, or null when the payment has none.</summary>
    public async Task<StoredReceipt?> FindAsync(Guid paymentId, CancellationToken ct)
    {
        await using var command = db.CreateCommand("SELECT receipt_file_path,receipt_content_type,(receipt_data IS NOT NULL),COALESCE(receipt_file_name,'receipt') FROM payments WHERE id=@id AND is_trashed=FALSE AND (receipt_file_path IS NOT NULL OR receipt_data IS NOT NULL);");
        command.Parameters.AddWithValue("id", paymentId);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new StoredReceipt(reader.IsDBNull(0) ? null : reader.GetString(0), reader.IsDBNull(1) ? null : reader.GetString(1),
            reader.GetBoolean(2), Path.GetFileName(reader.GetString(3)));
    }
}
