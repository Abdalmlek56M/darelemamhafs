import { requestPage } from '../services/apiClient'
import { MAX_PAGE_SIZE } from './pagination'

export type AllPages<T> = { items: T[]; total: number; truncated: boolean }

/** Safety cap: 30 pages of 100 = 3000 rows per source. Past it the screen says so instead of hiding rows. */
export const MAX_FETCH_PAGES = 30

/**
 * Reads every page of one list (page 1, 2, 3 ... until the server's total is reached), so a
 * merged view never silently stops at the first 100 rows. `pathFor` builds the URL for a page.
 */
export async function fetchAllPages<T>(pathFor: (page: number, pageSize: number) => string, maxPages = MAX_FETCH_PAGES): Promise<AllPages<T>> {
  const first = await requestPage<T[]>(pathFor(1, MAX_PAGE_SIZE), undefined, MAX_PAGE_SIZE)
  const items = [...first.data]
  const total = first.meta.total
  let page = 1
  while (items.length < total && page < maxPages) {
    page += 1
    const next = await requestPage<T[]>(pathFor(page, MAX_PAGE_SIZE), undefined, MAX_PAGE_SIZE)
    if (next.data.length === 0) break
    items.push(...next.data)
  }
  return { items, total, truncated: items.length < total }
}
