import { useState } from 'react'
import { useBackGuard } from '../lib/urlTab'
import { LogOut, PhoneOff, ShieldAlert } from 'lucide-react'
import type { LiveKitRoomInfo } from './roomTypes'
import TourLauncher from '../tour/TourLauncher'
import { roomTour } from '../tour/data/room'
import RoomConfirmDialog from './RoomConfirmDialog'

type Props = {
  room: LiveKitRoomInfo
  onLeave: () => void
  /** Present for the host only. */
  onEndRoom?: () => void
}

export default function RoomTopBar({ room, onLeave, onEndRoom }: Props) {
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  // Phone Back (or a slip of the thumb on the leave button) asks first instead of dropping out of the class.
  useBackGuard(true, () => setConfirmLeave(true))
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
          <TourLauncher tour={roomTour} userId="device" className="compact-button" />
          <button type="button" data-tour="room.leave" className="secondary-button compact-button" onClick={() => setConfirmLeave(true)}>
            <LogOut size={15} /> مغادرة
          </button>
          {onEndRoom && (
            <>
              <span className="room-top-divider" aria-hidden="true" />
              <button type="button" data-tour="room.end" className="room-end-btn" onClick={() => setConfirmEnd(true)}>
                <PhoneOff size={15} /> إنهاء للجميع
              </button>
            </>
          )}
        </div>
      </header>

      {confirmLeave && (
        <RoomConfirmDialog
          title="مغادرة الغرفة؟"
          message="ستخرج من الغرفة وتقدر ترجع لها من نفس الرابط."
          confirmLabel="مغادرة"
          cancelLabel="البقاء"
          onCancel={() => setConfirmLeave(false)}
          onConfirm={() => { setConfirmLeave(false); onLeave() }}
        />
      )}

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
