using Dapper;
using Dar.Modules.Secretariat.Abstractions;
using Dar.Modules.Secretariat.Domain;
using Npgsql;

namespace Dar.Modules.Secretariat.Persistence;

public sealed class StudentRepository(NpgsqlDataSource dataSource) : IStudentRepository
{
    public async Task<bool> CodeExistsAsync(string code, CancellationToken ct)
    {
        await using var connection = await dataSource.OpenConnectionAsync(ct);
        return await connection.ExecuteScalarAsync<bool>(
            "SELECT EXISTS(SELECT 1 FROM students WHERE student_code=@code);", new { code });
    }

    public async Task<Student> CreateAsync(Student student, Guid actorId, CancellationToken ct)
    {
        await using var connection = await dataSource.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var row = await connection.QuerySingleAsync<Student>("""
            INSERT INTO students(student_code,full_name,age_years,phone,guardian_name,guardian_phone,joined_on,status,notes)
            VALUES(@StudentCode,@FullName,@AgeYears,@Phone,@GuardianName,@GuardianPhone,@JoinedOn,@Status,@Notes)
            RETURNING id AS Id, created_at AS CreatedAt, updated_at AS UpdatedAt;
            """, student, transaction);

        student.Id = row.Id;
        student.CreatedAt = row.CreatedAt;
        student.UpdatedAt = row.UpdatedAt;

        await connection.ExecuteAsync("""
            INSERT INTO audit_log(actor_user_id,action_code,entity_type,entity_id,details,request_path,http_method,can_restore)
            VALUES(@actorId,'student.create','student',@id,
                   jsonb_build_object('studentCode',@studentCode,'fullName',@fullName),
                   '/api/v1/students','POST',FALSE);
            """, new { actorId, id = student.Id, studentCode = student.StudentCode, fullName = student.FullName }, transaction);

        await transaction.CommitAsync(ct);
        return student;
    }

}
