using System.Security.Claims;

namespace Dar.Modules.Academic.Features.CircleHub;

public static class CircleHubEndpoints
{
    public static IEndpointRouteBuilder MapCircleHubEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/circles").WithTags("circle-hub");

        // Public/authenticated invite landing card
        group.MapGet("/invite/{code}", async (
                string code,
                ClaimsPrincipal? principal,
                CircleInviteHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.GetPublicInviteAsync(code, principal, ct)))
            .AllowAnonymous()
            .Produces<PublicCircleInviteResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .WithName("GetPublicCircleInvite");

        // Submit join request using invite code
        group.MapPost("/invite/{code}/request", async (
                string code,
                SubmitJoinRequestBody body,
                ClaimsPrincipal principal,
                CircleInviteHandler handler,
                CancellationToken ct) =>
                Results.Created("/api/v1/circles/my-requests", await handler.SubmitJoinRequestAsync(code, body, principal, ct)))
            .RequireAuthorization()
            .Produces<MyJoinRequestItem>(StatusCodes.Status201Created)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .WithName("SubmitCircleJoinRequest");

        // Applicant's own requests
        group.MapGet("/my-requests", async (
                ClaimsPrincipal principal,
                CircleInviteHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.ListMyRequestsAsync(principal, ct)))
            .RequireAuthorization()
            .Produces<IReadOnlyList<MyJoinRequestItem>>(StatusCodes.Status200OK)
            .WithName("ListMyCircleJoinRequests");

        // Staff / custom-role approvers queue
        group.MapGet("/join-requests", async (
                string? status,
                Guid? circleId,
                ClaimsPrincipal principal,
                CircleInviteHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.ListJoinRequestsAsync(status, circleId, principal, ct)))
            .RequireAuthorization()
            .Produces<IReadOnlyList<CircleJoinRequestItem>>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("ListCircleJoinRequests");

        group.MapPost("/join-requests/{requestId:guid}/approve", async (
                Guid requestId,
                ReviewJoinRequestBody body,
                ClaimsPrincipal principal,
                CircleInviteHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.ApproveJoinRequestAsync(requestId, body, principal, ct)))
            .RequireAuthorization()
            .Produces<CircleJoinRequestItem>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .WithName("ApproveCircleJoinRequest");

        group.MapPost("/join-requests/{requestId:guid}/reject", async (
                Guid requestId,
                ReviewJoinRequestBody body,
                ClaimsPrincipal principal,
                CircleInviteHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.RejectJoinRequestAsync(requestId, body, principal, ct)))
            .RequireAuthorization()
            .Produces<CircleJoinRequestItem>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .WithName("RejectCircleJoinRequest");

        // Per-circle invite settings
        group.MapGet("/{circleId:guid}/invite", async (
                Guid circleId,
                ClaimsPrincipal principal,
                CircleInviteHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.GetCircleInviteAsync(circleId, principal, ct)))
            .RequireAuthorization()
            .Produces<CircleInviteSettingsResponse>(StatusCodes.Status200OK)
            .WithName("GetCircleInviteSettings");

        group.MapPut("/{circleId:guid}/invite", async (
                Guid circleId,
                UpdateCircleInviteBody body,
                ClaimsPrincipal principal,
                CircleInviteHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.UpdateCircleInviteAsync(circleId, body, principal, ct)))
            .RequireAuthorization()
            .Produces<CircleInviteSettingsResponse>(StatusCodes.Status200OK)
            .WithName("UpdateCircleInviteSettings");

        // Circle Hub summary (chat + content + live room)
        group.MapGet("/{circleId:guid}/hub", async (
                Guid circleId,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.GetHubAsync(circleId, principal, ct)))
            .RequireAuthorization()
            .Produces<CircleHubSummaryResponse>(StatusCodes.Status200OK)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .WithName("GetCircleHub");

        // Circle Chat
        group.MapGet("/{circleId:guid}/messages", async (
                Guid circleId,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.ListMessagesAsync(circleId, principal, ct)))
            .RequireAuthorization()
            .Produces<IReadOnlyList<CircleMessageItem>>(StatusCodes.Status200OK)
            .WithName("ListCircleMessages");

        group.MapPost("/{circleId:guid}/messages", async (
                Guid circleId,
                PostMessageBody body,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
                Results.Created($"/api/v1/circles/{circleId}/messages", await handler.PostMessageAsync(circleId, body, principal, ct)))
            .RequireAuthorization()
            .Produces<CircleMessageItem>(StatusCodes.Status201Created)
            .WithName("PostCircleMessage");

        group.MapPut("/{circleId:guid}/chat-lock", async (
                Guid circleId,
                ChatLockBody body,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
            {
                await handler.SetChatLockAsync(circleId, body.Locked, principal, ct);
                return Results.Ok(new { locked = body.Locked });
            })
            .RequireAuthorization()
            .WithName("SetCircleChatLock");

        group.MapPost("/{circleId:guid}/messages/{messageId:guid}/pin", async (
                Guid circleId,
                Guid messageId,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
            {
                await handler.TogglePinMessageAsync(circleId, messageId, principal, ct);
                return Results.NoContent();
            })
            .RequireAuthorization()
            .WithName("TogglePinCircleMessage");

        group.MapDelete("/{circleId:guid}/messages/{messageId:guid}", async (
                Guid circleId,
                Guid messageId,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
            {
                await handler.DeleteMessageAsync(circleId, messageId, principal, ct);
                return Results.NoContent();
            })
            .RequireAuthorization()
            .WithName("DeleteCircleMessage");

        // Circle Content / Posts (supports JSON and multipart/form-data with attachment)
        group.MapGet("/{circleId:guid}/posts", async (
                Guid circleId,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
                Results.Ok(await handler.ListPostsAsync(circleId, principal, ct)))
            .RequireAuthorization()
            .Produces<IReadOnlyList<CirclePostItem>>(StatusCodes.Status200OK)
            .WithName("ListCirclePosts");

        group.MapPost("/{circleId:guid}/posts", async (
                Guid circleId,
                HttpRequest httpRequest,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
            {
                if (httpRequest.HasFormContentType)
                {
                    var form = await httpRequest.ReadFormAsync(ct);
                    var kind = form["kind"].ToString();
                    var title = form["title"].ToString();
                    var body = form["body"].ToString();
                    var linkUrl = form["linkUrl"].ToString();
                    var isPinned = bool.TryParse(form["isPinned"].ToString(), out var p) && p;
                    var file = form.Files.GetFile("file");
                    var created = await handler.CreatePostAsync(circleId, kind, title, body, linkUrl, isPinned, file, principal, ct);
                    return Results.Created($"/api/v1/circles/{circleId}/posts/{created.Id}", created);
                }

                var json = await httpRequest.ReadFromJsonAsync<CreatePostJsonBody>(ct)
                           ?? throw new Dar.Common.Domain.AppException("البيانات المرسلة غير صالحة.", 400);
                var createdJson = await handler.CreatePostAsync(circleId, json.Kind, json.Title, json.Body, json.LinkUrl, json.IsPinned, null, principal, ct);
                return Results.Created($"/api/v1/circles/{circleId}/posts/{createdJson.Id}", createdJson);
            })
            .RequireAuthorization()
            .DisableAntiforgery()
            .Produces<CirclePostItem>(StatusCodes.Status201Created)
            .WithName("CreateCirclePost");

        group.MapDelete("/{circleId:guid}/posts/{postId:guid}", async (
                Guid circleId,
                Guid postId,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
            {
                await handler.DeletePostAsync(circleId, postId, principal, ct);
                return Results.NoContent();
            })
            .RequireAuthorization()
            .WithName("DeleteCirclePost");

        group.MapGet("/{circleId:guid}/posts/{postId:guid}/file", async (
                Guid circleId,
                Guid postId,
                bool? download,
                ClaimsPrincipal principal,
                CircleHubHandler handler,
                CancellationToken ct) =>
            {
                var (fullPath, fileName, mime) = await handler.ResolvePostAttachmentAsync(circleId, postId, principal, ct);
                return download == true
                    ? Results.File(fullPath, mime, fileDownloadName: fileName, enableRangeProcessing: true)
                    : Results.File(fullPath, mime, enableRangeProcessing: true);
            })
            .RequireAuthorization()
            .WithName("GetCirclePostAttachment");

        return app;
    }
}
