import { useRef, type ReactNode } from 'react'
import { Maximize2, Minimize2, Pin, PinOff } from 'lucide-react'
import type { Track } from 'livekit-client'
import { MediaElement } from './RoomTile'
import { useFullscreen } from './useFullscreen'

type Props = {
  name: string
  track: Track
  /** Drawing over the shared picture. */
  overlay?: ReactNode
  roomPinned?: boolean
  onToggleRoomPin?: () => void
}

/** A shared screen shown large, with a full-screen toggle. */
export default function RoomScreenSpotlight({ name, track, overlay, roomPinned = false, onToggleRoomPin }: Props) {
  const ref = useRef<HTMLDivElement | null>(null)
  const { fullscreen, toggleFullscreen } = useFullscreen(ref)
  return (
    <div ref={ref} className={`room-spotlight${fullscreen ? ' is-fullscreen' : ''}`}>
      <div className="room-spotlight-media">
        <MediaElement key={name} track={track} kind="video" fit="contain" />
        {overlay}
      </div>
      <div className="room-spotlight-bar">
        <span>شاشة {name}</span>
        {onToggleRoomPin && (
          <button type="button" className="secondary-button compact-button" aria-pressed={roomPinned} onClick={onToggleRoomPin}>
            {roomPinned ? <PinOff size={15} /> : <Pin size={15} />}
            <span>{roomPinned ? 'إلغاء التثبيت للجميع' : 'تثبيت للجميع'}</span>
          </button>
        )}
        <button
          type="button"
          className="secondary-button compact-button"
          aria-label={fullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
          onClick={() => void toggleFullscreen()}
        >
          {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          <span>{fullscreen ? 'تصغير' : 'ملء الشاشة'}</span>
        </button>
      </div>
    </div>
  )
}
