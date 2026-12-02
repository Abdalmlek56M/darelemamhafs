using System.Security.Claims;
using Dar.Common.Permissions;
using Dar.Common.Validation;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Dar.Modules.Academic.Persistence;
using Npgsql;

namespace Dar.Modules.Academic.Features.Circles;

/// <summary>POST /api/circles and PUT /api/circles/{id}: one circle row, no slots. Same checks, order, statuses and messages as the legacy API.</summary>
public sealed class CircleSaveHandler(NpgsqlDataSource db, CircleWriteRepository circles, CircleReadRepository reads)
{
    public async Task<IResult> CreateAsync(CircleWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var errors = CircleRules.Validate(request);
        if (errors is not null) return Results.ValidationProblem(errors);
        var (refusal, fee) = CircleFeeGate.ForCreate(principal, request.MonthlyFee);
        if (refusal is not null) return refusal;
        var code = string.IsNullOrWhiteSpace(request.CircleCode) ? RecordRules.NewCode("CIR") : request.CircleCode.Trim();
        try
        {
            await using var conn = await db.OpenConnectionAsync(ct);
            var id = await circles.InsertAsync(conn, null, request, code, fee, ct);
            return Results.Created($"/api/circles/{id}", await reads.FindAsync(id, FinanceAccess.CanRead(principal), ct));
        }
        catch (PostgresException ex) when (CircleSaveConflicts.From(ex, CircleSaveKind.Create) is not null)
        {
            return CircleSaveConflicts.From(ex, CircleSaveKind.Create)!;
        }
    }

    public async Task<IResult> UpdateAsync(Guid id, CircleWriteRequest request, ClaimsPrincipal principal, CancellationToken ct)
    {
        var errors = CircleRules.Validate(request);
        if (errors is not null) return Results.ValidationProblem(errors);
        var (refusal, fee) = CircleFeeGate.ForUpdate(principal, request.MonthlyFee);
        if (refusal is not null) return refusal;
        try
        {
            await using var conn = await db.OpenConnectionAsync(ct);
            if (await circles.UpdateAsync(conn, null, id, request, fee, ct) == 0) return Results.NotFound();
            return Results.Ok(await reads.FindAsync(id, FinanceAccess.CanRead(principal), ct));
        }
        catch (PostgresException ex) when (CircleSaveConflicts.From(ex, CircleSaveKind.Update) is not null)
        {
            return CircleSaveConflicts.From(ex, CircleSaveKind.Update)!;
        }
    }
}
