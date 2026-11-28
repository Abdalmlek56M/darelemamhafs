import { useEffect, useState, type RefObject } from 'react'

const exitBrowserFullscreen = () => {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
}

/** Full screen with a CSS fallback for browsers (iOS Safari) that refuse it for a div. */
export function useFullscreen(ref: RefObject<HTMLElement | null>) {
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFullscreen(false) }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      exitBrowserFullscreen()
    }
  }, [])

  const toggleFullscreen = async () => {
    if (fullscreen) {
      exitBrowserFullscreen()
      setFullscreen(false)
      return
    }
    setFullscreen(true)
    await ref.current?.requestFullscreen?.().catch(() => undefined)
  }

  return { fullscreen, toggleFullscreen }
}
