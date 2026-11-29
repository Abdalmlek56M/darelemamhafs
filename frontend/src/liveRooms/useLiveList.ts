import { useEffect, useState } from 'react'

export const LIVE_POLL_MS = 15_000

/** A list of live rooms kept fresh while the page is visible. Null until the first answer. */
export function useLiveList<T>(load: () => Promise<{ rooms: T[] }>) {
  const [rooms, setRooms] = useState<T[] | null>(null)

  useEffect(() => {
    let active = true
    const read = () => {
      if (document.visibilityState === 'hidden') return
      Promise.resolve()
        .then(load)
        .then((result) => { if (active) setRooms(Array.isArray(result?.rooms) ? result.rooms : []) })
        // A failed refresh keeps what is shown; the next one tries again.
        .catch(() => { if (active) setRooms((current) => current ?? []) })
    }
    read()
    const timer = window.setInterval(read, LIVE_POLL_MS)
    document.addEventListener('visibilitychange', read)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
    }
  }, [load])

  return rooms
}
