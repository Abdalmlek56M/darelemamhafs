using System.Security.Claims;
using Dar.Common.Pagination;
using Dar.Common.Permissions;
using Npgsql;

namespace Dar.Modules.Secretariat.Features.TeacherNotes;

/// <summary>A note a teacher wrote on a session or on a student's attendance.</summary>
public sealed record TeacherNote(
    Guid Id, string Kind, Guid TeacherId, string TeacherName, string CircleName, DateOnly Date, string Note,
    DateTimeOffset MarkedAt, string? StudentName, string? StudentCode);

public sealed record TeacherOption(Guid Id, string Name);

public sealed record TeacherNotesResponse(
    int Count, IReadOnlyList<TeacherNote> Notes, IReadOnlyList<TeacherOption> Teachers, string? Banner);

/// <summary>Reads the teacher notes screen. The SQL is the legacy statement, unchanged.</summary>
public sealed class TeacherNotesRepository(NpgsqlDataSource dataSource)
{
    private const string NotesQuery = """
        SELECT combined.*, COUNT(*) OVER() AS total
        FROM (
            SELECT 'session' AS kind, ta.id, ta.teacher_id, t.full_name, c.name, ta.session_date,
                   ta.note, ta.marked_at, NULL::text AS student_name, NULL::text AS student_code
            FROM teacher_attendance ta
            JOIN teachers t ON t.id=ta.teacher_id AND t.is_trashed=FALSE
            JOIN circles c ON c.id=ta.circle_id AND c.is_trashed=FALSE
            WHERE ta.is_trashed=FALSE AND {{CIRCLE:c.id}}
              AND ta.note IS NOT NULL AND btrim(ta.note)<>''
              AND (@teacher::uuid IS NULL OR t.id=@teacher)
              AND (@kind='all' OR @kind='session')

            UNION ALL

            SELECT 'student', sa.id, c.teacher_id, t.full_name, c.name, sa.session_date,
                   sa.note, sa.marked_at, s.full_name, s.student_code
            FROM student_attendance sa
            JOIN circle_enrollments ce ON ce.id=sa.enrollment_id AND ce.is_trashed=FALSE
            JOIN students s ON s.id=ce.student_id AND s.is_trashed=FALSE
            JOIN circles c ON c.id=ce.circle_id AND c.is_trashed=FALSE
            JOIN teachers t ON t.id=c.teacher_id AND t.is_trashed=FALSE
            WHERE sa.is_trashed=FALSE AND {{CIRCLE:c.id}}
              AND sa.note IS NOT NULL AND btrim(sa.note)<>''
              AND (@teacher::uuid IS NULL OR t.id=@teacher)
              AND (@kind='all' OR @kind='student')
        ) combined
        ORDER BY combined.session_date DESC, combined.marked_at DESC, combined.id
        LIMIT @take OFFSET @skip;
        """;

    public async Task<(List<TeacherNote> Notes, long Total)> NotesAsync(
        ClaimsPrincipal principal, string kind, Guid? teacherId, PageRequest paging, bool paged, CancellationToken ct)
    {
        await using var cmd = await ScopeSql.CommandAsync(dataSource, principal, NotesQuery, ct);
        cmd.Parameters.AddWithValue("teacher", (object?)teacherId ?? DBNull.Value);
        cmd.Parameters.AddWithValue("kind", kind);
        cmd.Parameters.AddWithValue("take", paged ? paging.PageSize : 250);
        cmd.Parameters.AddWithValue("skip", paged ? paging.Offset : 0L);
        var notes = new List<TeacherNote>();
        long total = 0;
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                total = reader.ReadTotal();
                notes.Add(new TeacherNote(
                    reader.GetGuid(1), reader.GetString(0), reader.GetGuid(2), reader.GetString(3), reader.GetString(4),
                    reader.GetFieldValue<DateOnly>(5), reader.GetString(6), reader.GetFieldValue<DateTimeOffset>(7),
                    reader.IsDBNull(8) ? null : reader.GetString(8), reader.IsDBNull(9) ? null : reader.GetString(9)));
            }
        }
        total = await PaginationRules.EnsureTotalAsync(cmd, total, paged, ct);
        return (notes, total);
    }

    public async Task<List<TeacherOption>> TeachersAsync(CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("SELECT id,full_name FROM teachers WHERE is_trashed=FALSE ORDER BY full_name;");
        var teachers = new List<TeacherOption>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct)) teachers.Add(new TeacherOption(reader.GetGuid(0), reader.GetString(1)));
        return teachers;
    }

    public async Task<string?> BannerAsync(CancellationToken ct)
    {
        await using var cmd = dataSource.CreateCommand("SELECT teacher_notes_banner FROM school_settings WHERE id=1 AND teacher_notes_banner_active=TRUE;");
        return await cmd.ExecuteScalarAsync(ct) is string text && !string.IsNullOrWhiteSpace(text) ? text.Trim() : null;
    }
}

public static class TeacherNotesEndpoint
{
    /// <summary>GET /api/admin/teacher-notes?kind=all|session|student&amp;teacherId&amp;page&amp;pageSize (teachers.read, scoped rows).</summary>
    public static IEndpointRouteBuilder MapTeacherNotes(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/teacher-notes", async Task<IResult> (
                string? kind, Guid? teacherId, int? page, int? pageSize, HttpContext http, ClaimsPrincipal principal,
                TeacherNotesRepository repository, CancellationToken ct) =>
            {
                var filterKind = string.IsNullOrWhiteSpace(kind) ? "all" : kind.Trim().ToLowerInvariant();
                if (filterKind is not ("all" or "session" or "student"))
                    return Results.ValidationProblem(new Dictionary<string, string[]> { ["kind"] = ["استخدم all أو session أو student."] });
                var paging = new PageRequest(page, pageSize);
                var paged = page is not null || pageSize is not null;
                var (notes, total) = await repository.NotesAsync(principal, filterKind, teacherId, paging, paged, ct);
                PaginationHeaderWriter.Write(http.Response, total, paging, notes.Count, paged);
                return Results.Ok(new TeacherNotesResponse(
                    notes.Count, notes, await repository.TeachersAsync(ct), await repository.BannerAsync(ct)));
            })
            .RequireAuthorization("teachers.read")
            .Produces<TeacherNotesResponse>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .WithName("ListTeacherNotes")
            .WithTags("secretariat");
        return app;
    }
}
