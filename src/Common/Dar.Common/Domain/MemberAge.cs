namespace Dar.Common.Domain;

public static class MemberAge
{
    public static int On(DateOnly birth, DateOnly today)
    {
        var years = today.Year - birth.Year;
        return birth.AddYears(years) > today ? years - 1 : years;
    }
}
