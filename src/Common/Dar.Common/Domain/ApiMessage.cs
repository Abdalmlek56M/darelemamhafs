namespace Dar.Common.Domain;

/// <summary>The {"message": "..."} body that refusals (404, 409, 403) carry, named so the OpenAPI document can describe it.</summary>
public sealed record ApiMessage(string Message);
