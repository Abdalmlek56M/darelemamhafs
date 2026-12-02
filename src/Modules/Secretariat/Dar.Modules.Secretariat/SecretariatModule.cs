using Dar.Modules.Secretariat.Abstractions;
using Dar.Modules.Secretariat.Features.CreateStudent;
using Dar.Modules.Secretariat.Features.GetStudent;
using Dar.Modules.Secretariat.Features.ListStudents;
using Dar.Modules.Secretariat.Features.StudentWrites;
using Dar.Modules.Secretariat.Features.Students;
using Dar.Modules.Secretariat.Features.Teachers;
using Dar.Modules.Secretariat.Features.TeacherNotes;
using Dar.Modules.Secretariat.Persistence;

namespace Dar.Modules.Secretariat;

public static class SecretariatModule
{
    public static IServiceCollection AddSecretariatModule(this IServiceCollection services)
    {
        services.AddScoped<IStudentRepository, StudentRepository>();
        services.AddScoped<ListStudentsHandler>();
        services.AddScoped<GetStudentHandler>();
        services.AddScoped<CreateStudentHandler>();
        services.AddScoped<TeacherNotesRepository>();
        services.AddScoped<StudentReadRepository>();
        services.AddScoped<StudentHistoryRepository>();
        services.AddScoped<TeacherReadRepository>();
        services.AddScoped<TeacherHistoryRepository>();
        services.AddScoped<StudentWriteRepository>();
        services.AddScoped<TeacherWriteRepository>();
        services.AddScoped<StudentSaveHandler>();
        services.AddScoped<StudentStatusHandler>();
        services.AddScoped<TeacherSaveHandler>();
        return services;
    }

    public static IEndpointRouteBuilder MapSecretariatEndpoints(this IEndpointRouteBuilder app)
    {
        var students = app.MapGroup("/api/v1/students").WithTags("secretariat");
        students.MapListStudents();
        students.MapGetStudent();
        students.MapCreateStudent();
        app.MapTeacherNotes();
        app.MapStudentReads();
        app.MapTeacherReads();
        app.MapStudentWrites();
        app.MapTeacherWrites();
        return app;
    }
}
