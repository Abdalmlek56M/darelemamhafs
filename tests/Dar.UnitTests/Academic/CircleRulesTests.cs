using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;

namespace Dar.UnitTests.Academic;

/// <summary>Characterizes the circle and slot validation moved from the legacy endpoints (same rules, same Arabic messages).</summary>
public sealed class CircleRulesTests
{
    private static CircleWriteRequest Circle(string name = "حلقة", decimal? fee = 100, string type = "group", string? code = null, string? schedule = null, DateOnly? starts = null) =>
        new(code, name, null, fee, schedule, true, starts ?? new DateOnly(2026, 2, 1), type);

    [Fact]
    public void A_valid_circle_has_no_errors() => Assert.Null(CircleRules.Validate(Circle()));

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void The_name_is_required(string name) =>
        Assert.Equal("اسم الحلقة مطلوب وبحد أقصى 160 حرفًا.", CircleRules.Validate(Circle(name))!["name"][0]);

    [Fact]
    public void The_name_has_a_limit() => Assert.Contains("name", CircleRules.Validate(Circle(new string('ا', 161)))!.Keys);

    [Fact]
    public void A_negative_fee_a_long_code_and_a_long_schedule_are_refused()
    {
        var errors = CircleRules.Validate(Circle(fee: -1, code: new string('c', 41), schedule: new string('s', 301)))!;
        Assert.Equal(["monthlyFee", "circleCode", "scheduleText"], errors.Keys.OrderBy(k => k == "monthlyFee" ? 0 : k == "circleCode" ? 1 : 2));
    }

    [Fact]
    public void The_start_date_is_required() =>
        Assert.Equal("حدد تاريخ بدء الحلقة الفعلي.", CircleRules.Validate(Circle(starts: default(DateOnly)))!["startsOn"][0]);

    [Theory]
    [InlineData(null, "group")]
    [InlineData("", "group")]
    [InlineData(" Individual ", "individual")]
    public void The_type_defaults_to_group_and_is_lower_cased(string? input, string expected) =>
        Assert.Equal(expected, CircleRules.NormalizeCircleType(input));

    [Fact]
    public void An_unknown_type_is_refused() => Assert.Contains("circleType", CircleRules.Validate(Circle(type: "weekly"))!.Keys);

    [Theory]
    [InlineData(0, 15, "00:00", true)]
    [InlineData(6, 360, "23:59", true)]
    [InlineData(7, 60, "10:00", false)]
    [InlineData(-1, 60, "10:00", false)]
    [InlineData(1, 14, "10:00", false)]
    [InlineData(1, 361, "10:00", false)]
    [InlineData(1, 60, "9:00", false)]
    [InlineData(1, 60, "24:00", false)]
    [InlineData(1, 60, null, false)]
    public void A_slot_needs_a_day_a_duration_and_an_HH_mm_time(int day, int minutes, string? time, bool valid) =>
        Assert.Equal(valid, CircleRules.IsValidSlot(day, minutes, time, out _));

    [Fact]
    public void The_update_trims_the_time_text() => Assert.True(CircleRules.IsValidSlot(1, 60, " 08:30 ", out var time) && time == new TimeOnly(8, 30));

    private static readonly Guid Teacher = Guid.NewGuid();

    [Fact]
    public void No_slots_means_no_slot_errors() => Assert.Null(CircleRules.ValidateDrafts([], false, null));

    [Fact]
    public void Slots_need_an_active_circle_and_a_teacher()
    {
        var slots = new[] { new ScheduleSlotDraft(1, "10:00", 60) };
        Assert.Equal("لإضافة مواعيد فعلية، فعّل الحلقة وحدّد المعلمة المسؤولة أولًا.", CircleRules.ValidateDrafts(slots, false, Teacher)!["slots"][0]);
        Assert.Contains("slots", CircleRules.ValidateDrafts(slots, true, null)!.Keys);
        Assert.Null(CircleRules.ValidateDrafts(slots, true, Teacher));
    }

    [Fact]
    public void Duplicate_slots_in_one_save_and_more_than_twenty_are_refused()
    {
        var duplicate = new[] { new ScheduleSlotDraft(1, "10:00", 60), new ScheduleSlotDraft(1, "10:00", 30) };
        Assert.Equal("توجد مواعيد مكررة داخل طلب الحفظ نفسه (نفس اليوم والوقت).", CircleRules.ValidateDrafts(duplicate, true, Teacher)!["slots"][0]);
        var many = Enumerable.Range(0, 21).Select(i => new ScheduleSlotDraft(i % 7, $"{6 + i / 7:00}:00", 15)).ToArray();
        Assert.Equal("لا يمكن حفظ أكثر من 20 موعدًا أسبوعيًا للحلقة الواحدة.", CircleRules.ValidateDrafts(many, true, Teacher)!["slots"][0]);
    }

    [Fact]
    public void A_bad_slot_is_reported_once_with_the_format_message() =>
        Assert.StartsWith("مواعيد الحلقة غير صحيحة", CircleRules.ValidateDrafts([new ScheduleSlotDraft(9, "10:00", 60)], true, Teacher)!["slots"][0]);
}
