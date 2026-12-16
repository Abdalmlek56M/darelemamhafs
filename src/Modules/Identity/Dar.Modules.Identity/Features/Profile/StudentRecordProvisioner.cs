using System.Security.Cryptography;
using Npgsql;

namespace Dar.Modules.Identity.Features.Profile;

/// <summary>
/// Ensures every self-registered student account (email/password or Google + completed profile)
/// has a linked row in <c>students</c> (<c>app_users.student_id</c>), so admins and supervisors
/// can immediately enroll them into circles manually or in bulk and so they can join live rooms.
/// </summary>
public static class StudentRecordProvisioner
{
    public static async Task<Guid?> EnsureForStudentUserAsync(
        NpgsqlConnection conn,
        NpgsqlTransaction tx,
        Guid userId,
        ValidatedUserProfile profile,
        string sourceNote,
        CancellationToken ct)
    {
        string? roleCode = null;
        Guid? existingStudentId = null;
        await using (var sel = new NpgsqlCommand(
            "SELECT role_code, student_id FROM app_users WHERE id = @uid FOR UPDATE;", conn, tx))
        {
            sel.Parameters.AddWithValue("uid", userId);
            await using var r = await sel.ExecuteReaderAsync(ct);
            if (!await r.ReadAsync(ct)) return null;
            roleCode = r.IsDBNull(0) ? null : r.GetString(0);
            existingStudentId = r.IsDBNull(1) ? null : r.GetGuid(1);
        }

        if (!string.Equals(roleCode, "student", StringComparison.OrdinalIgnoreCase))
            return existingStudentId;

        var bestPhone = !string.IsNullOrWhiteSpace(profile.WhatsappPhone) ? profile.WhatsappPhone : profile.Phone;
        int? ageYears = Math.Clamp(DateOnly.FromDateTime(DateTime.UtcNow).Year - profile.DateOfBirth.Year, 4, 110);

        if (existingStudentId is { } sid)
        {
            await using var upd = new NpgsqlCommand("""
                UPDATE students
                SET full_name = @name,
                    phone = COALESCE(@phone, phone),
                    age_years = COALESCE(@age, age_years),
                    updated_at = now()
                WHERE id = @sid;
                """, conn, tx);
            upd.Parameters.AddWithValue("name", profile.DisplayName);
            upd.Parameters.AddWithValue("phone", (object?)bestPhone ?? DBNull.Value);
            upd.Parameters.AddWithValue("age", (object?)ageYears ?? DBNull.Value);
            upd.Parameters.AddWithValue("sid", sid);
            await upd.ExecuteNonQueryAsync(ct);
            return sid;
        }

        var studentId = Guid.NewGuid();
        var studentCode = "STU-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(3));
        var notesParts = new List<string> { sourceNote };
        if (!string.IsNullOrWhiteSpace(profile.Country)) notesParts.Add($"البلد: {profile.Country}");
        if (!string.IsNullOrWhiteSpace(profile.Nationality)) notesParts.Add($"الجنسية: {profile.Nationality}");
        if (!string.IsNullOrWhiteSpace(profile.TelegramHandle)) notesParts.Add($"تليجرام: {profile.TelegramHandle}");

        await using (var ins = new NpgsqlCommand("""
            INSERT INTO students (id, student_code, full_name, age_years, phone, joined_on, status, notes)
            VALUES (@id, @code, @name, @age, @phone, CURRENT_DATE, 'active', @notes);
            """, conn, tx))
        {
            ins.Parameters.AddWithValue("id", studentId);
            ins.Parameters.AddWithValue("code", studentCode);
            ins.Parameters.AddWithValue("name", profile.DisplayName);
            ins.Parameters.AddWithValue("age", (object?)ageYears ?? DBNull.Value);
            ins.Parameters.AddWithValue("phone", (object?)bestPhone ?? DBNull.Value);
            ins.Parameters.AddWithValue("notes", string.Join(" · ", notesParts));
            await ins.ExecuteNonQueryAsync(ct);
        }

        await using (var link = new NpgsqlCommand(
            "UPDATE app_users SET student_id = @sid, updated_at = now() WHERE id = @uid;", conn, tx))
        {
            link.Parameters.AddWithValue("sid", studentId);
            link.Parameters.AddWithValue("uid", userId);
            await link.ExecuteNonQueryAsync(ct);
        }

        return studentId;
    }
}
