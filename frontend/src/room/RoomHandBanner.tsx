import { Hand, Mic } from 'lucide-react'
import type { LiveParticipantTile } from './roomTypes'

type Props = {
  /** Students with a hand up, earliest first. */
  raised: LiveParticipantTile[]
  onAllow: (userId: string) => void
  onShowAll: () => void
}

/** The host's signal that someone asks to speak, with the one-tap answer right there. */
export default function RoomHandBanner({ raised, onAllow, onShowAll }: Props) {
  const first = raised[0]
  if (!first) return null
  const others = raised.length - 1
  return (
    <div className="room-hand-banner" role="status" aria-live="polite">
      <span className="room-waiting-text"><Hand size={15} aria-hidden="true" /> <strong>{first.name}</strong> يطلب الكلام</span>
      <div className="room-row-actions">
        <button type="button" className="room-action-btn is-accept" onClick={() => onAllow(first.identity)}>
          <Mic size={15} /> السماح بالتحدث
        </button>
        {others > 0 && (
          <button type="button" className="room-action-btn" onClick={onShowAll}>و{others} غيره — عرض الكل</button>
        )}
      </div>
    </div>
  )
}
