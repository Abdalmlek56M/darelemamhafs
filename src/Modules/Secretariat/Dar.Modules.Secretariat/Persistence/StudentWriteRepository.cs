using Dar.Common.Domain;
using Dar.Common.Persistence;
using Dar.Modules.Secretariat.Contracts;
using Npgsql;

namespace Dar.Modules.Secretariat.Persistence;

/// <summary>The student statements of the admin screens, moved from the legacy endpoints unchanged. Each call runs on the caller's connection.</summary>
public sealed class StudentWriteRepository
{
    private const string InsertSql = """
        INSERT INTO students(student_code, full_name, age_years, phone, guardian_name, guardian_phone, joined_on, status, notes, gender, guardian_gender)
        VALUES(@code, @name, @age, @phone, @guardian, @guardianPhone, @joined, @status, @notes, @gender, @guardianGender)
        RETURNING id;
        """;

    private const string UpdateSql = """
        UPDATE students SET student_code=COALESCE(NULLIF(@code,''),student_code), full_name=@name, age_years=@age,
            phone=@phone, guardian_name=@guardian, guardian_phone=@guardianPhone, joined_on=@joined,
            notes=@notes, gender=@gender, guardian_gender=@guardianGender, updated_at=now()
        WHERE id=@id AND is_trashed=FALSE;
        """;

    public async Task<Guid> InsertAsync(NpgsqlConnection conn, NpgsqlTransaction tx, StudentWriteRequest r, string code, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(InsertSql, conn, tx);
        Bind(cmd, r, code);
        // FINAL 1.11: new students get the server's Africa/Cairo day, not the browser date.
        cmd.Parameters["joined"].Value = CairoTime.Today();
        return (Guid)(await cmd.ExecuteScalarAsync(ct) ?? throw new InvalidOperationException("لم يرجع سجل الطالب بعد الحفظ."));
    }

    /// <summary>Rows changed: 0 when the student is missing or in the trash. A blank code keeps the stored one.</summary>
    public async Task<int> UpdateAsync(NpgsqlConnection conn, Guid id, StudentWriteRequest r, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(UpdateSql, conn);
        Bind(cmd, r, r.StudentCode?.Trim() ?? string.Empty);
        cmd.Parameters.AddWithValue("id", id);
        return await cmd.ExecuteNonQueryAsync(ct);
    }

    /// <summary>The saved status of a live student, or null when it is missing or in the trash.</summary>
    public async Task<string?> StatusOfAsync(NpgsqlConnection conn, Guid id, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("SELECT status FROM students WHERE id=@id AND is_trashed=FALSE;", conn);
        cmd.Parameters.AddWithValue("id", id);
        return await cmd.ExecuteScalarAsync(ct) as string;
    }

    public async Task<PersonNote?> AddNoteAsync(NpgsqlConnection conn, Guid studentId, string text, Guid actor, string createdBy, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("INSERT INTO student_notes(student_id,note_text,created_by) SELECT s.id,@text,@actor FROM students s WHERE s.id=@student AND s.is_trashed=FALSE RETURNING id, note_text, created_at;", conn);
        cmd.Parameters.AddWithValue("student", studentId);
        cmd.Parameters.AddWithValue("text", text.Trim());
        cmd.Parameters.AddWithValue("actor", actor);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? new PersonNote(reader.GetGuid(0), reader.GetString(1), reader.GetFieldValue<DateTimeOffset>(2), createdBy) : null;
    }

    private static void Bind(NpgsqlCommand cmd, StudentWriteRequest r, string code)
    {
        cmd.Parameters.AddWithValue("code", code);
        cmd.Parameters.AddWithValue("name", r.FullName.Trim());
        cmd.Parameters.AddWithValue("age", r.AgeYears is null ? DBNull.Value : r.AgeYears.Value);
        cmd.AddNullableText("phone", r.Phone);
        cmd.AddNullableText("guardian", r.GuardianName);
        cmd.AddNullableText("guardianPhone", r.GuardianPhone);
        cmd.Parameters.AddWithValue("joined", r.JoinedOn);
        cmd.Parameters.AddWithValue("status", r.Status);
        cmd.AddNullableText("notes", r.Notes);
        cmd.AddNullableText("gender", MemberGender.NormalizeOrNull(r.Gender));
        cmd.AddNullableText("guardianGender", MemberGender.NormalizeOrNull(r.GuardianGender));
    }
}
