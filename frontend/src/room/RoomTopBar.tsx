import { useState } from 'react'
import { LogOut, PhoneOff, ShieldAlert } from 'lucide-react'
import type { LiveKitRoomInfo } from './roomTypes'
import RoomConfirmDialog from './RoomConfirmDialog'

type Props = {
  room: LiveKitRoomInfo
  onLeave: () => void
  /** Present for the host only. */
  onEndRoom?: () => void
}

export default function RoomTopBar({ room, onLeave, onEndRoom }: Props) {
  const [confirmEnd, setConfirmEnd] = useState(false)
  return (
    <>
      <header className="room-topbar">
        <div className="room-title-group">
          <h1>{room.title}</h1>
          {room.isChildren && (
            <span className="status-pill"><ShieldAlert size={13} /> حلقة أطفال</span>
          )}
        </div>
        <div className="room-top-actions">
          <button type="button" className="secondary-button compact-button" onClick={onLeave}>
            <LogOut size={15} /> مغادرة
          </button>
          {onEndRoom && (
            <>
              <span className="room-top-divider" aria-hidden="true" />
              <button type="button" className="room-end-btn" onClick={() => setConfirmEnd(true)}>
                <PhoneOff size={15} /> إنهاء للجميع
              </button>
            </>
          )}
        </div>
      </header>

      {confirmEnd && (
        <RoomConfirmDialog
          title="إنهاء الاجتماع للجميع؟"
          message="سيتم إخراج جميع المشاركين وإغلاق الغرفة نهائيًا. لا يمكن التراجع عن هذا الإجراء."
          confirmLabel="إنهاء للجميع"
          onCancel={() => setConfirmEnd(false)}
          onConfirm={() => { setConfirmEnd(false); onEndRoom?.() }}
        />
      )}
    </>
  )
}
