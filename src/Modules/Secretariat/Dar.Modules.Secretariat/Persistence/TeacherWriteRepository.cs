using Dar.Common.Domain;
using Dar.Common.Persistence;
using Dar.Modules.Secretariat.Contracts;
using Npgsql;

namespace Dar.Modules.Secretariat.Persistence;

/// <summary>The teacher statements of the admin screens, moved from the legacy endpoints unchanged.</summary>
public sealed class TeacherWriteRepository
{
    public async Task<Guid> InsertAsync(NpgsqlConnection conn, NpgsqlTransaction tx, TeacherWriteRequest r, string code, decimal rate, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("INSERT INTO teachers(teacher_code,full_name,phone,hourly_rate,status,notes,gender) VALUES(@code,@name,@phone,@rate,@status,@notes,@gender) RETURNING id;", conn, tx);
        cmd.Parameters.AddWithValue("code", code);
        cmd.Parameters.AddWithValue("rate", rate);
        Bind(cmd, r);
        return (Guid)(await cmd.ExecuteScalarAsync(ct) ?? throw new InvalidOperationException("لم يرجع سجل المعلمة."));
    }

    /// <summary>Rows changed: 0 when the teacher is missing or in the trash. A null rate keeps the stored one.</summary>
    public async Task<int> UpdateAsync(NpgsqlConnection conn, Guid id, TeacherWriteRequest r, decimal? rate, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("UPDATE teachers SET teacher_code=COALESCE(NULLIF(@code,''),teacher_code),full_name=@name,phone=@phone,hourly_rate=COALESCE(@rate,hourly_rate),status=@status,notes=@notes,gender=@gender,updated_at=now() WHERE id=@id AND is_trashed=FALSE;", conn);
        cmd.Parameters.AddWithValue("id", id);
        cmd.Parameters.AddWithValue("code", r.TeacherCode?.Trim() ?? string.Empty);
        cmd.AddNullableDecimal("rate", rate);
        Bind(cmd, r);
        return await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<PersonNote?> AddNoteAsync(NpgsqlConnection conn, Guid teacherId, string text, Guid actor, string createdBy, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand("INSERT INTO teacher_notes(teacher_id,note_text,created_by) SELECT t.id,@text,@actor FROM teachers t WHERE t.id=@teacher AND t.is_trashed=FALSE RETURNING id,note_text,created_at;", conn);
        cmd.Parameters.AddWithValue("teacher", teacherId);
        cmd.Parameters.AddWithValue("text", text.Trim());
        cmd.Parameters.AddWithValue("actor", actor);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct) ? new PersonNote(reader.GetGuid(0), reader.GetString(1), reader.GetFieldValue<DateTimeOffset>(2), createdBy) : null;
    }

    private static void Bind(NpgsqlCommand cmd, TeacherWriteRequest r)
    {
        cmd.Parameters.AddWithValue("name", r.FullName.Trim());
        cmd.AddNullableText("phone", r.Phone);
        cmd.Parameters.AddWithValue("status", r.Status);
        cmd.AddNullableText("notes", r.Notes);
        cmd.AddNullableText("gender", MemberGender.NormalizeOrNull(r.Gender));
    }
}
