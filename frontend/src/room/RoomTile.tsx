import { useEffect, useRef } from 'react'
import { Hand, Mic, MicOff, Pin, PinOff, Users } from 'lucide-react'
import type { Track } from 'livekit-client'
import type { LiveParticipantTile } from './roomTypes'
import RoomGuestTag from './RoomGuestTag'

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
  /** Place in the raised-hands queue, starting at 1. */
  handOrder?: number
  size?: 'grid' | 'compact' | 'large'
  /** This viewer's own focus. */
  pinned?: boolean
  onTogglePin?: () => void
  /** Pinned by the host for everyone. */
  roomPinned?: boolean
  onToggleRoomPin?: () => void
}

export default function RoomTile({
  tile, handOrder, size = 'grid', pinned = false, onTogglePin, roomPinned = false, onToggleRoomPin,
}: TileProps) {
  const label = `${tile.name}${tile.isLocal ? ' (أنت)' : ''}`
  const onStage = pinned && size === 'large'
  const PinIcon = onStage ? PinOff : Pin
  return (
    <article className={`room-tile is-${size}${pinned ? ' is-pinned' : ''}${tile.isSpeaking ? ' is-speaking' : ''}`}>
      {tile.videoTrack
        ? <MediaElement track={tile.videoTrack} kind="video" fit={size === 'large' ? 'contain' : 'cover'} />
        : <div className="room-tile-avatar">{tile.name.slice(0, 1)}</div>}
      {onTogglePin && (
        <button
          type="button"
          className="room-tile-pin"
          aria-pressed={pinned}
          aria-label={onStage ? `إلغاء التركيز على ${tile.name}` : `تكبير ${tile.name} عندي`}
          onClick={onTogglePin}
        >
          {pinned && <span className="room-pin-mark"><PinIcon size={14} />{onStage ? ' إلغاء التركيز' : ''}</span>}
        </button>
      )}
      {onToggleRoomPin && (
        <button
          type="button"
          className="room-tile-roompin"
          aria-pressed={roomPinned}
          aria-label={roomPinned ? `إلغاء تثبيت ${tile.name} للجميع` : `تثبيت ${tile.name} للجميع`}
          onClick={onToggleRoomPin}
        >
          {roomPinned ? <PinOff size={14} /> : <Users size={14} />}
          <span>{roomPinned ? 'إلغاء التثبيت للجميع' : 'تثبيت للجميع'}</span>
        </button>
      )}
      {!onToggleRoomPin && roomPinned && <span className="room-roompin-mark">مثبّت للجميع</span>}
      {handOrder !== undefined && (
        <span className="room-hand-badge" role="img" aria-label={`يد مرفوعة، الترتيب ${handOrder}`}>
          <Hand size={14} aria-hidden="true" /> {handOrder}
        </span>
      )}
      <div className="room-tile-footer">
        <span className="room-tile-name">
          <span className="room-tile-label" title={label}>{label}</span>
          <RoomGuestTag guest={tile.isGuest} />
        </span>
        <span
          className={`room-tile-mic${tile.isSpeaking ? ' is-speaking' : ''}`}
          role="img"
          aria-label={tile.isSpeaking ? 'يتحدث الآن' : tile.micEnabled ? 'الميكروفون مفتوح' : 'الميكروفون مغلق'}
        >
          {tile.micEnabled ? <Mic size={14} /> : <MicOff size={14} />}
        </span>
      </div>
    </article>
  )
}
