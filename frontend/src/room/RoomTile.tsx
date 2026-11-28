import { useEffect, useRef } from 'react'
import { Hand, Mic, MicOff, Pin, PinOff } from 'lucide-react'
import type { Track } from 'livekit-client'
import type { LiveParticipantTile } from './roomTypes'

export function MediaElement({
  track,
  kind,
  fit = 'cover',
}: {
  track: Track
  kind: 'video' | 'audio'
  fit?: 'cover' | 'contain'
}) {
  const ref = useRef<HTMLMediaElement | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    track.attach(el)
    return () => { track.detach(el) }
  }, [track])
  return kind === 'video'
    ? <video ref={(el) => { ref.current = el }} autoPlay playsInline muted style={{ objectFit: fit }} />
    : <audio ref={(el) => { ref.current = el }} autoPlay />
}

type TileProps = {
  tile: LiveParticipantTile
  handRaised: boolean
  size?: 'grid' | 'compact' | 'large'
  pinned?: boolean
  onTogglePin?: () => void
}

export default function RoomTile({ tile, handRaised, size = 'grid', pinned = false, onTogglePin }: TileProps) {
  const label = `${tile.name}${tile.isLocal ? ' (أنت)' : ''}`
  const onStage = pinned && size === 'large'
  const PinIcon = onStage ? PinOff : Pin
  return (
    <article className={`room-tile is-${size}${pinned ? ' is-pinned' : ''}`}>
      {tile.videoTrack
        ? <MediaElement track={tile.videoTrack} kind="video" fit={size === 'large' ? 'contain' : 'cover'} />
        : <div className="room-tile-avatar">{tile.name.slice(0, 1)}</div>}
      {onTogglePin && (
        <button
          type="button"
          className="room-tile-pin"
          aria-pressed={pinned}
          aria-label={onStage ? `إلغاء تثبيت ${tile.name}` : `تثبيت ${tile.name}`}
          onClick={onTogglePin}
        >
          {(pinned || size === 'large') && (
            <span className="room-pin-mark"><PinIcon size={14} />{onStage ? ' إلغاء التثبيت' : ''}</span>
          )}
        </button>
      )}
      <div className="room-tile-footer">
        <span className="room-tile-name">
          <span className="room-tile-label" title={label}>{label}</span>
          {handRaised && <Hand size={13} className="room-hand-icon" aria-label="يد مرفوعة" />}
        </span>
        <span className="room-tile-mic" aria-hidden="true">
          {tile.micEnabled ? <Mic size={14} /> : <MicOff size={14} />}
        </span>
      </div>
    </article>
  )
}
