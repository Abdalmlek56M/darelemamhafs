import { Check, X } from 'lucide-react'
import type { ModerationAction, RoomParticipantRecord } from './roomTypes'
import RoomGuestTag from './RoomGuestTag'

type Props = {
  waiting: RoomParticipantRecord[]
  onModerate: (action: ModerationAction, userId: string) => void
  onShowAll: () => void
}

/** Always-visible signal for the host: who is waiting, with the decision right there. */
export default function RoomWaitingBanner({ waiting, onModerate, onShowAll }: Props) {
  const first = waiting[0]
  if (!first) return null
  const others = waiting.length - 1
  return (
    <div className="room-waiting-banner" role="alert">
      <span className="room-waiting-text"><strong>{first.displayName}</strong><RoomGuestTag guest={first.isGuest} /> في غرفة الانتظار</span>
      <div className="room-row-actions">
        <button type="button" className="room-action-btn is-accept" onClick={() => onModerate('admit', first.userId)}><Check size={15} /> قبول</button>
        <button type="button" className="room-action-btn is-danger" onClick={() => onModerate('deny', first.userId)}><X size={15} /> رفض</button>
        {others > 0 && (
          <button type="button" className="room-action-btn" onClick={onShowAll}>و{others} غيره — عرض الكل</button>
        )}
      </div>
    </div>
  )
}
