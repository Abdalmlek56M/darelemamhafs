import { useEffect, useRef } from 'react'
import { LocalVideoTrack, Track, type Room } from 'livekit-client'
import { WHITEBOARD_CAPTURE_TRACK_NAME } from '../roomHelpers'
import type { RoomState } from '../live/roomState'

const WIDTH = 1280
const HEIGHT = 720
const FPS = 15

function solidBg(bg: RoomState['board']['background']): string {
  if (bg === 'white') return '#ffffff'
  if (bg === 'dark') return '#0c1a1c'
  return '#0f172a'
}

type Params = {
  /** Only active when host has the board open while voice_screen recording is running and no manual screen share is active. */
  active: boolean
  canvas: HTMLCanvasElement | null
  background: RoomState['board']['background']
  room: Room | null
}

/**
 * Publishes a crisp 720p @ 15fps capture of the whiteboard canvas as a LiveKit ScreenShare track
 * (tagged `dar-whiteboard-capture` so UI tiles ignore it while server Egress records it automatically).
 */
export function useWhiteboardRecording({ active, canvas, background, room }: Params) {
  const bgRef = useRef(background)
  bgRef.current = background

  useEffect(() => {
    if (!active || !canvas || !room) return
    if (typeof document === 'undefined') return

    const offscreen = document.createElement('canvas')
    offscreen.width = WIDTH
    offscreen.height = HEIGHT
    const ctx = offscreen.getContext('2d')
    if (!ctx || typeof offscreen.captureStream !== 'function') return

    const drawFrame = () => {
      ctx.fillStyle = solidBg(bgRef.current)
      ctx.fillRect(0, 0, WIDTH, HEIGHT)
      if (canvas.width > 0 && canvas.height > 0) {
        const scale = Math.min(WIDTH / canvas.width, HEIGHT / canvas.height)
        const dw = canvas.width * scale
        const dh = canvas.height * scale
        const dx = (WIDTH - dw) / 2
        const dy = (HEIGHT - dh) / 2
        ctx.drawImage(canvas, dx, dy, dw, dh)
      }
    }

    drawFrame()
    const timer = window.setInterval(drawFrame, Math.round(1000 / FPS))

    let cancelled = false
    let publishedTrack: LocalVideoTrack | null = null
    let stream: MediaStream | null = null

    const start = async () => {
      try {
        stream = offscreen.captureStream(FPS)
        const mediaTrack = stream.getVideoTracks()[0]
        if (!mediaTrack || cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        const lkTrack = new LocalVideoTrack(mediaTrack, undefined, false)
        if (cancelled) {
          lkTrack.stop()
          return
        }
        await room.localParticipant.publishTrack(lkTrack, {
          source: Track.Source.ScreenShare,
          name: WHITEBOARD_CAPTURE_TRACK_NAME,
          simulcast: false,
          videoEncoding: { maxBitrate: 1_200_000, maxFramerate: FPS },
        })
        if (cancelled) {
          await room.localParticipant.unpublishTrack(lkTrack, true).catch(() => undefined)
          lkTrack.stop()
          return
        }
        publishedTrack = lkTrack
      } catch {
        // Non-fatal: audio recording continues uninterrupted even if canvas capture is unsupported.
      }
    }

    void start()

    return () => {
      cancelled = true
      window.clearInterval(timer)
      if (publishedTrack) {
        void room.localParticipant.unpublishTrack(publishedTrack, true).catch(() => undefined)
        publishedTrack.stop()
        publishedTrack = null
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
        stream = null
      }
    }
  }, [active, canvas, room])
}
