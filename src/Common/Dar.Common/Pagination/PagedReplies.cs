using Microsoft.AspNetCore.Http;

namespace Dar.Common.Pagination;

/// <summary>
/// The answer of a list route that pages only when the caller sent page or pageSize: the rows as a JSON array and the
/// X-Total-Count, X-Page, X-Page-Size and X-Truncated headers (the same envelope every legacy list route uses).
/// </summary>
public static class PagedReplies
{
    public static Task<IResult> ListAsync<T>(
        HttpContext http, int? page, int? pageSize, Func<PageRequest, bool, Task<(List<T> Rows, long Total)>> load) =>
        ListAsync(http, page, pageSize, load, rows => rows);

    /// <summary>Same, with the body shaped from the rows (for a list answered as an object such as {count, rows}).</summary>
    public static async Task<IResult> ListAsync<T>(
        HttpContext http, int? page, int? pageSize, Func<PageRequest, bool, Task<(List<T> Rows, long Total)>> load, Func<List<T>, object> shape)
    {
        var paging = new PageRequest(page, pageSize);
        var paged = page is not null || pageSize is not null;
        var (rows, total) = await load(paging, paged);
        PaginationHeaderWriter.Write(http.Response, total, paging, rows.Count, paged);
        return Results.Ok(shape(rows));
    }
}
