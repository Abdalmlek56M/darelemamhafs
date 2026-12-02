using System.Security.Claims;
using System.Text.Json;
using Dar.Common.Audit;
using Dar.Common.Domain;
using Dar.Modules.Attendance.Contracts;
using Dar.Modules.Attendance.Persistence;
using Npgsql;

namespace Dar.Modules.Attendance.Features.Payroll;

/// <summary>
/// Lock and unlock a payroll month. A locked month refuses every change of teacher attendance and pay, so both
/// actions need a reason and leave an audit row in the same transaction. Same checks, statuses and Arabic messages as the legacy API.
/// </summary>
public sealed class PayrollLockHandler(NpgsqlDataSource db, PayrollLockRepository repository)
{
    public async Task<IResult> GetAsync(string? month, CancellationToken ct) =>
        BillingMonth.TryParseTrimmed(month, out var billingMonth)
            ? Results.Ok(await repository.ReadAsync(billingMonth, ct))
            : BillingMonth.Invalid();

    public async Task<IResult> LockAsync(PayrollLockRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!BillingMonth.TryParseTrimmed(request.Month, out var month)) return BillingMonth.Invalid();
        if (string.IsNullOrWhiteSpace(request.Note)) return NoteRequired("اكتب سبب قفل المسير.");
        var note = request.Note.Trim();
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        await repository.LockAsync(connection, transaction, month, AuditActor.IdOf(principal), note, ct);
        await WriteAuditAsync(connection, transaction, principal, "payroll.lock", note, ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(await repository.ReadAsync(month, ct));
    }

    public async Task<IResult> UnlockAsync(PayrollLockRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        if (!BillingMonth.TryParseTrimmed(request.Month, out var month)) return BillingMonth.Invalid();
        if (string.IsNullOrWhiteSpace(request.Note)) return NoteRequired("اكتب سبب فتح المسير.");
        var note = request.Note.Trim();
        await using var connection = await db.OpenConnectionAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        if (!await repository.UnlockAsync(connection, transaction, month, AuditActor.IdOf(principal), note, ct))
        {
            await transaction.RollbackAsync(ct);
            return Results.NotFound(new ApiMessage("لا يوجد قفل لهذا الشهر."));
        }
        await WriteAuditAsync(connection, transaction, principal, "payroll.unlock", note, ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(await repository.ReadAsync(month, ct));
    }

    private static IResult NoteRequired(string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { ["note"] = [message] });

    private static Task WriteAuditAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, ClaimsPrincipal principal, string action, string note, CancellationToken ct) =>
        AuditLogWriter.WriteAsync(connection, transaction, AuditActor.IdOf(principal), principal.FindFirst("display_name")?.Value,
            action, "payroll_lock", null,
            detailsJson: JsonSerializer.Serialize(new { note }), requestPath: "/api/admin/payroll", httpMethod: "POST",
            cancellationToken: ct);
}
