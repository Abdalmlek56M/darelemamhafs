using Dar.Common.Domain;
using Dar.Common.Persistence;
using Dar.Modules.Academic.Contracts;
using Dar.Modules.Academic.Domain;
using Npgsql;

namespace Dar.Modules.Academic.Persistence;

/// <summary>The circle statements of the admin screens, moved from the legacy endpoints unchanged. Each call runs on the caller's connection and transaction.</summary>
public sealed class CircleWriteRepository
{
    private const string InsertSql = "INSERT INTO circles(circle_code,name,teacher_id,monthly_fee,schedule_text,is_active,starts_on,circle_type,is_children,audience_gender) VALUES(@code,@name,@teacher,@fee,@schedule,@active,@starts,@circleType,@isChildren,@audienceGender) RETURNING id;";

    private const string UpdateSql = "UPDATE circles SET circle_code=COALESCE(NULLIF(@code,''),circle_code),name=@name,teacher_id=@teacher,monthly_fee=COALESCE(@fee,monthly_fee),schedule_text=@schedule,is_active=@active,starts_on=@starts,circle_type=@circleType,is_children=@isChildren,audience_gender=@audienceGender,updated_at=now() WHERE id=@id AND is_trashed=FALSE;";

    public async Task<Guid> InsertAsync(NpgsqlConnection conn, NpgsqlTransaction? tx, CircleWriteRequest r, string code, decimal fee, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(InsertSql, conn, tx);
        command.Parameters.AddWithValue("code", code);
        command.Parameters.AddWithValue("fee", fee);
        BindShared(command, r);
        return (Guid)(await command.ExecuteScalarAsync(ct) ?? throw new InvalidOperationException("لم يرجع سجل الحلقة."));
    }

    /// <summary>Rows changed: 0 when the circle is missing or in the trash. A null fee keeps the stored one.</summary>
    public async Task<int> UpdateAsync(NpgsqlConnection conn, NpgsqlTransaction? tx, Guid id, CircleWriteRequest r, decimal? fee, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(UpdateSql, conn, tx);
        command.Parameters.AddWithValue("id", id);
        command.Parameters.AddWithValue("code", r.CircleCode?.Trim() ?? string.Empty);
        command.AddNullableDecimal("fee", fee);
        BindShared(command, r);
        return await command.ExecuteNonQueryAsync(ct);
    }

    /// <summary>Locks a live circle for the rest of the transaction; false when it is missing or in the trash.</summary>
    public async Task<bool> LockAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid id, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("SELECT id FROM circles WHERE id=@id AND is_trashed=FALSE FOR UPDATE;", conn, tx);
        command.Parameters.AddWithValue("id", id);
        return await command.ExecuteScalarAsync(ct) is not null;
    }

    /// <summary>A with-schedule update replaces the weekly plan: live slots go to the trash (history stays), new ones are inserted after.</summary>
    public async Task TrashLiveSlotsAsync(NpgsqlConnection conn, NpgsqlTransaction tx, Guid circleId, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("UPDATE circle_schedule_slots SET is_trashed=TRUE WHERE circle_id=@id AND is_trashed=FALSE;", conn, tx);
        command.Parameters.AddWithValue("id", circleId);
        await command.ExecuteNonQueryAsync(ct);
    }

    private static void BindShared(NpgsqlCommand command, CircleWriteRequest r)
    {
        command.Parameters.AddWithValue("name", r.Name.Trim());
        command.AddNullableGuid("teacher", r.TeacherId);
        command.AddNullableText("schedule", r.ScheduleText);
        command.Parameters.AddWithValue("active", r.IsActive);
        command.Parameters.AddWithValue("starts", r.StartsOn);
        command.Parameters.AddWithValue("circleType", CircleRules.NormalizeCircleType(r.CircleType));
        command.Parameters.AddWithValue("isChildren", r.IsChildren);
        command.AddNullableText("audienceGender", MemberGender.NormalizeOrNull(r.AudienceGender));
    }
}
