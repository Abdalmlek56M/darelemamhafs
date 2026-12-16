import { useCallback, useEffect, useState } from 'react'

export const LIVE_POLL_MS = 8_000

/**
 * A list of live rooms kept fresh while the page is visible. `rooms` is null until the first answer.
 * `failed` is true when the first answer never came (a failed refresh later keeps what is shown); `retry` asks again.
 */
export function useLiveList<T>(load: () => Promise<{ rooms: T[] }>) {
  const [rooms, setRooms] = useState<T[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => { setFailed(false); setAttempt((value) => value + 1) }, [])

  useEffect(() => {
    let active = true
    const read = () => {
      if (document.visibilityState === 'hidden') return
      Promise.resolve()
        .then(load)
        .then((result) => { if (active) { setFailed(false); setRooms(Array.isArray(result?.rooms) ? result.rooms : []) } })
        // A failed refresh keeps what is shown; with nothing shown yet it says so (it must not claim "no rooms").
        .catch(() => { if (active) setFailed(true) })
    }
    read()
    const timer = window.setInterval(read, LIVE_POLL_MS)
    document.addEventListener('visibilitychange', read)
    window.addEventListener('focus', read)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
      window.removeEventListener('focus', read)
    }
  }, [load, attempt])

  return { rooms, failed: failed && rooms === null, retry }
}
