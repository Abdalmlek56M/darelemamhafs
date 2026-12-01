import { useEffect, useRef } from 'react'

/**
 * Reloads a paged list after the app saved something. The app state replaces its array
 * after every save (add, edit, delete), so a new reference means "the page is stale".
 */
export function useReloadOnChange(value: unknown, reload: () => void) {
  const previous = useRef(value)
  useEffect(() => {
    if (previous.current === value) return
    previous.current = value
    reload()
  }, [value, reload])
}
