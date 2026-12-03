using Dar.Common.Domain;

namespace Dar.Modules.Finance.Features;

/// <summary>The refusal answers of the money writes: a 400 problem document per field, and the {"message"} body of 404 and 409.</summary>
public static class FinanceReplies
{
    public static IResult Problem(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });

    public static IResult NotFound(string message) => Results.NotFound(new ApiMessage(message));

    public static IResult Conflict(string message) => Results.Conflict(new ApiMessage(message));
}
