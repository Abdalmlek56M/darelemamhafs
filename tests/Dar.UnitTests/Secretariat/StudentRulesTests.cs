using Dar.Modules.Secretariat.Contracts;
using Dar.Modules.Secretariat.Domain;

namespace Dar.UnitTests.Secretariat;

/// <summary>Characterizes the student and teacher validation moved from the legacy endpoints (same rules, same Arabic messages).</summary>
public sealed class StudentRulesTests
{
    private static StudentWriteRequest Student(string name = "طالب", int? age = 9, string? phone = "0100", string status = "active", string? gender = "male", string? code = null, DateOnly? joined = null) =>
        new(code, name, age, phone, "ولي", "0101", joined ?? new DateOnly(2026, 2, 1), status, null, gender, "female");

    [Fact]
    public void A_valid_student_has_no_errors() => Assert.Null(StudentRules.Validate(Student()));

    [Fact]
    public void The_name_is_required_and_limited()
    {
        Assert.Equal("اسم الطالب مطلوب وبحد أقصى 180 حرفًا.", StudentRules.Validate(Student(" "))!["fullName"][0]);
        Assert.Contains("fullName", StudentRules.Validate(Student(new string('ا', 181)))!.Keys);
    }

    [Fact]
    public void Age_phone_status_gender_and_date_are_checked()
    {
        var errors = StudentRules.Validate(Student(age: 121, phone: "01x", status: "gone", gender: "x", joined: default(DateOnly)))!;
        Assert.Equal(["ageYears", "gender", "joinedOn", "phone", "status"], errors.Keys.Order(StringComparer.Ordinal));
        Assert.Equal("العمر يجب أن يكون بين صفر و120 سنة.", errors["ageYears"][0]);
        Assert.Equal("تاريخ الالتحاق غير صحيح.", errors["joinedOn"][0]);
    }

    [Fact]
    public void The_two_phone_fields_have_their_own_message()
    {
        var errors = StudentRules.Validate(Student(phone: "a") with { GuardianPhone = "b" })!;
        Assert.StartsWith("رقم الهاتف", errors["phone"][0]);
        Assert.StartsWith("هاتف ولي الأمر", errors["guardianPhone"][0]);
    }

    [Theory]
    [InlineData("active")]
    [InlineData("paused")]
    [InlineData("withdrawn")]
    [InlineData("archived")]
    public void Every_known_status_is_accepted(string status) => Assert.Null(StudentRules.Validate(Student(status: status)));

    [Theory]
    [InlineData(null, false)]
    [InlineData("", false)]
    [InlineData("   ", false)]
    [InlineData("ملاحظة", true)]
    public void A_note_needs_text(string? text, bool valid) => Assert.Equal(valid, StudentRules.ValidateNote(text) is null);

    [Fact]
    public void A_note_has_a_limit() =>
        Assert.Equal("اكتب ملاحظة من 1 إلى 10000 حرف.", StudentRules.ValidateNote(new string('n', 10001))!["noteText"][0]);

    private static TeacherWriteRequest Teacher(string name = "معلمة", string status = "active", decimal? rate = 10, string? gender = "female") =>
        new(null, name, "0100", rate, status, null, gender);

    [Fact]
    public void A_valid_teacher_has_no_errors() => Assert.Null(TeacherRules.Validate(Teacher()));

    [Fact]
    public void Teacher_name_rate_status_and_gender_are_checked()
    {
        var errors = TeacherRules.Validate(Teacher(" ", "paused", -1, "x"))!;
        Assert.Equal(["fullName", "gender", "hourlyRate", "status"], errors.Keys.Order(StringComparer.Ordinal));
        Assert.Equal("حالة المعلمة غير صحيحة.", errors["status"][0]);
        Assert.Equal("أجر الساعة لا يمكن أن يكون سالبًا.", errors["hourlyRate"][0]);
    }

    [Fact]
    public void A_teacher_account_gets_the_portal_permissions_only() =>
        Assert.DoesNotContain(TeacherRules.AccountPermissions, code => code is "users.manage" or "finance.read");
}
