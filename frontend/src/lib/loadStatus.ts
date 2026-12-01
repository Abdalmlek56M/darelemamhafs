/** Status of one background list load, so a screen can tell "failed" and "loading" from "empty". */
export type LoadStatusEntry = { loading: boolean; error: string | null; loadedOnce: boolean }

export type LoadStatusMap<Key extends string> = Record<Key, LoadStatusEntry>

export const idleLoadStatus: LoadStatusEntry = { loading: false, error: null, loadedOnce: false }

export function initialLoadStatus<Key extends string>(keys: readonly Key[]): LoadStatusMap<Key> {
  return Object.fromEntries(keys.map((key) => [key, idleLoadStatus])) as LoadStatusMap<Key>
}

export function loadFailureMessage(error: unknown, fallback = 'تعذر الاتصال بالخادم.'): string {
  return error instanceof Error && error.message ? error.message : fallback
}
