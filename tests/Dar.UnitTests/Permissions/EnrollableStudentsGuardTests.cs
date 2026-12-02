using Dar.Common.Permissions;

namespace Dar.UnitTests.Permissions;

/// <summary>Pins the enrollable-students rule exactly as the legacy host wrote it before it moved to Dar.Common.</summary>
public sealed class EnrollableStudentsGuardTests
{
    [Fact]
    public void Counts_requested_students_that_are_neither_unassigned_nor_in_scope()
    {
        const string legacy = "SELECT COUNT(*) FROM unnest(@students) AS requested(id) WHERE NOT (NOT EXISTS(SELECT 1 FROM circle_enrollments live WHERE live.student_id=requested.id AND live.is_trashed=FALSE) OR "
            + "(@scope_all OR EXISTS(SELECT 1 FROM circle_enrollments scope_ce JOIN circles scope_c ON scope_c.id=scope_ce.circle_id WHERE scope_ce.student_id=requested.id AND scope_ce.is_trashed=FALSE AND scope_c.is_trashed=FALSE AND scope_c.id = ANY(@scope_circles))));";

        Assert.Equal(legacy, EnrollableStudentsGuard.BlockedCountSql);
    }

    [Fact]
    public void Refusal_is_the_same_403_body_as_every_other_scope_refusal()
    {
        Assert.Equal("هذا السجل خارج نطاقك.", UnscopedOnlyEndpointFilter.DeniedMessage);
    }
}
