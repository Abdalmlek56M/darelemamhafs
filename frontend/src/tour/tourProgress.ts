import type { TourId } from './tourTypes'

export type TourStatus = 'inprogress' | 'done' | 'skipped'
export type TourProgress = { version: number; status: TourStatus; step: number }

const PREFIX = 'dar.tour.'

/** One key per tour and per person: another account on the same phone starts fresh. No server storage exists for this yet. */
export function progressKey(tour: TourId, userId: string): string {
  return PREFIX + tour + '.' + userId
}

function browserStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

export function readProgress(tour: TourId, userId: string, version: number, storage: Storage | null = browserStorage()): TourProgress | null {
  if (!storage || !userId) return null
  try {
    const raw = storage.getItem(progressKey(tour, userId))
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<TourProgress>
    const statuses: TourStatus[] = ['inprogress', 'done', 'skipped']
    if (!value || value.version !== version || !statuses.includes(value.status as TourStatus)) return null
    const step = Number.isInteger(value.step) && (value.step as number) >= 0 ? (value.step as number) : 0
    return { version, status: value.status as TourStatus, step }
  } catch {
    return null
  }
}

export function writeProgress(tour: TourId, userId: string, progress: TourProgress, storage: Storage | null = browserStorage()): void {
  if (!storage || !userId) return
  try { storage.setItem(progressKey(tour, userId), JSON.stringify(progress)) } catch { /* storage full or blocked: the tour just starts again next time */ }
}
