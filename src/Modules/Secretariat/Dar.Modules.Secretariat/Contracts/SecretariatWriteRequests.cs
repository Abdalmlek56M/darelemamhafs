namespace Dar.Modules.Secretariat.Contracts;

/// <summary>Body of POST/PUT /api/students. The account fields create a guardian sign-in with the student (users.manage).</summary>
public sealed record StudentWriteRequest(
    string? StudentCode, string FullName, int? AgeYears, string? Phone, string? GuardianName, string? GuardianPhone,
    DateOnly JoinedOn, string Status, string? Notes, string? Gender = null, string? GuardianGender = null,
    string? AccountUsername = null, string? AccountPassword = null);

/// <summary>Body of PATCH /api/students/{id}/status. EffectiveOn defaults to today.</summary>
public sealed record StudentStatusRequest(string Status, DateOnly? EffectiveOn = null);

/// <summary>Body of POST /api/students/{id}/notes and /api/teachers/{id}/notes.</summary>
public sealed record StudentNoteRequest(string NoteText);

/// <summary>Body of POST/PUT /api/teachers. Username and Password create the teacher's sign-in with the record.</summary>
public sealed record TeacherWriteRequest(
    string? TeacherCode, string FullName, string? Phone, decimal? HourlyRate, string Status, string? Notes,
    string? Gender = null, string? Username = null, string? Password = null);
