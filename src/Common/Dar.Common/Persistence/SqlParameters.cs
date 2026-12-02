using Npgsql;
using NpgsqlTypes;

namespace Dar.Common.Persistence;

/// <summary>Parameter helpers every admin write used to repeat: blank text becomes NULL, a missing guid stays typed.</summary>
public static class SqlParameters
{
    /// <summary>Trimmed text, or NULL when blank.</summary>
    public static void AddNullableText(this NpgsqlCommand command, string name, string? value) =>
        command.Parameters.AddWithValue(name, string.IsNullOrWhiteSpace(value) ? DBNull.Value : value.Trim());

    /// <summary>A uuid parameter that stays typed even when NULL (a parameter used only inside jsonb_build_object has no column type to infer).</summary>
    public static void AddNullableGuid(this NpgsqlCommand command, string name, Guid? value) =>
        command.Parameters.Add(name, NpgsqlDbType.Uuid).Value = value.HasValue ? value.Value : DBNull.Value;

    public static void AddNullableDecimal(this NpgsqlCommand command, string name, decimal? value) =>
        command.Parameters.AddWithValue(name, value.HasValue ? value.Value : DBNull.Value);
}
