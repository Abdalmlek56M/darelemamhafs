import { useRef } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import type { Track } from 'livekit-client'
import { MediaElement } from './RoomTile'
import { useFullscreen } from './useFullscreen'

/** The shared screen chosen by this viewer, with a full-screen toggle. */
export default function RoomScreenSpotlight({ name, track }: { name: string; track: Track }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const { fullscreen, toggleFullscreen } = useFullscreen(ref)
  return (
    <div ref={ref} className={`room-spotlight${fullscreen ? ' is-fullscreen' : ''}`}>
      <MediaElement key={name} track={track} kind="video" fit="contain" />
      <div className="room-spotlight-bar">
        <span>شاشة {name}</span>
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
