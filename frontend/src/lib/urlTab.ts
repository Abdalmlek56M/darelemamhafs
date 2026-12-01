import { useEffect, useRef } from 'react'

/** The current tab/page lives in the address (?tab=...), so refresh keeps the place and the phone Back button goes to the previous tab. */
export function readUrlTab(search: string, key: string, allowed: readonly string[]): string | null {
  const value = new URLSearchParams(search).get(key)
  return value !== null && allowed.includes(value) ? value : null
}

/** Same address with the tab set (or removed when value is null). Other query parts and the hash stay. */
export function buildTabUrl(href: string, key: string, value: string | null): string {
  const url = new URL(href)
  if (value === null) url.searchParams.delete(key)
  else url.searchParams.set(key, value)
  return url.pathname + url.search + url.hash
}

type Options<T extends string> = {
  key?: string
  /** The page the screen shows now (the screen keeps its own state). */
  value: T
  /** Values a reload or Back may restore. Transient screens (a running class) are left out. */
  restorable: readonly T[]
  /** Shown when the address has no tab; it is the one value that is not written to the address. */
  fallback: T
  /** Called with the tab from the address on first load and on Back/Forward. Should validate permissions. */
  onChange: (next: T) => void
  enabled?: boolean
}

/** Keeps `value` and the address in step, using one history entry per change. */
export function useUrlTabSync<T extends string>({ key = 'tab', value, restorable, fallback, onChange, enabled = true }: Options<T>) {
  const started = useRef(false)
  const latest = useRef({ onChange, restorable, fallback })
  latest.current = { onChange, restorable, fallback }

  useEffect(() => {
    if (!enabled) { started.current = false; return }
    const current = (readUrlTab(window.location.search, key, latest.current.restorable) as T | null) ?? latest.current.fallback
    if (!started.current) {
      started.current = true
      if (current !== value) latest.current.onChange(current)
      return
    }
    if (current !== value) window.history.pushState(null, '', buildTabUrl(window.location.href, key, value === latest.current.fallback ? null : value))
  }, [enabled, key, value])

  useEffect(() => {
    if (!enabled) return
    const onPop = () => {
      const next = (readUrlTab(window.location.search, key, latest.current.restorable) as T | null) ?? latest.current.fallback
      latest.current.onChange(next)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [enabled, key])
}

/**
 * While `active`, the phone Back button does not leave: it calls onBack instead (for example "leave the room?").
 * One sentinel history entry is added and put back after each press.
 */
export function useBackGuard(active: boolean, onBack: () => void) {
  const latest = useRef(onBack)
  latest.current = onBack
  useEffect(() => {
    if (!active) return
    window.history.pushState({ backGuard: true }, '')
    const onPop = () => {
      window.history.pushState({ backGuard: true }, '')
      latest.current()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [active])
}
