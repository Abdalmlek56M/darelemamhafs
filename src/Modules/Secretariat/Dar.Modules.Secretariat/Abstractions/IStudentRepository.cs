using Dar.Modules.Secretariat.Domain;

namespace Dar.Modules.Secretariat.Abstractions;

public interface IStudentRepository
{
    Task<bool> CodeExistsAsync(string code, CancellationToken ct);
    Task<Student> CreateAsync(Student student, Guid actorId, CancellationToken ct);
}
