using System.Security.Claims;
using Dar.Common.Domain;
using Dar.Common.Pagination;
using Dar.Modules.Attendance.Persistence;
using Dar.Modules.Finance.Persistence;

namespace Dar.Api.Features.Assistant;

/// <summary>ADR-0011: what the asking user may see right now, computed here with that user's own permissions and scope
/// (the same repositories as the normal pages), never by the assistant. A teacher gets only their circles; a user without
/// attendance.access or finance.read gets nothing for that part. Capped so the signed question stays small.</summary>
public static class AssistantContext
{
    private const int MaxItems = 30;

    public static async Task<object> BuildAsync(ClaimsPrincipal user, StudentAttendanceReadRepository attendance,
        CollectionsRepository collections, CancellationToken ct)
    {
        var label = DateTime.UtcNow.AddHours(2).ToString("yyyy-MM");
        if (!BillingMonth.TryParse(label, out var month)) return new { month = (string?)null };

        object? absences = null, arrears = null;
        if (user.HasClaim("permission", "attendance.access"))
        {
            var (rows, _) = await attendance.ListAsync(month, user, new PageRequest(1, 100), false, ct);
            absences = rows.Where(r => r.Status == "absent").GroupBy(r => r.StudentName)
                .Select(g => new { student = g.Key, circle = g.First().CircleName, count = g.Count() })
                .OrderByDescending(x => x.count).Take(MaxItems).ToList();
        }
        if (user.HasClaim("permission", "finance.read"))
        {
            var (rows, _) = await collections.LoadAsync(user, month, null, ct);
            arrears = rows.Where(r => r.Balance > 0)
                .Select(r => new { student = r.StudentName, circle = r.CircleName, balance = r.Balance }).Take(MaxItems).ToList();
        }
        return new { month = label, absences, arrears };
    }
}
