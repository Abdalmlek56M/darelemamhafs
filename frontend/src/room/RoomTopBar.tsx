import { useState } from 'react'
import { useBackGuard } from '../lib/urlTab'
import { LogOut, Pause, PhoneOff, ShieldAlert } from 'lucide-react'
import type { LiveKitRoomInfo } from './roomTypes'
import type { RecordingMode, RecordingStatus } from './live/roomState'
import TourLauncher from '../tour/TourLauncher'
import { roomTour } from '../tour/data/room'
import RoomConfirmDialog from './RoomConfirmDialog'

export type TopBarRecording = {
  status: RecordingStatus
  mode: RecordingMode
  elapsedSeconds: number
}

type Props = {
  room: LiveKitRoomInfo
  recording?: TopBarRecording
  onLeave: () => void
  /** Present for the host only. */
  onEndRoom?: () => void
}

function formatTimer(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function RoomTopBar({ room, recording, onLeave, onEndRoom }: Props) {
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  // Phone Back (or a slip of the thumb on the leave button) asks first instead of dropping out of the class.
  useBackGuard(true, () => setConfirmLeave(true))
  const recModeLabel = recording?.mode === 'voice_screen' ? 'صوت وشاشة' : 'صوت'
  return (
    <>
      <header className="room-topbar">
        <div className="room-title-group">
          <h1>{room.title}</h1>
          {room.isChildren && (
            <span className="status-pill"><ShieldAlert size={13} /> حلقة أطفال</span>
          )}
          {recording && recording.status === 'recording' && (
            <span
              className="room-rec-pill is-live"
              role="status"
              aria-live="polite"
              title={`جاري تسجيل ${recModeLabel}`}
            >
              <span className="room-rec-pulse" aria-hidden="true" />
              <strong>يُسجَّل</strong>
              <span className="room-rec-meta">{recModeLabel}</span>
              <span className="room-rec-timer" dir="ltr">{formatTimer(recording.elapsedSeconds)}</span>
            </span>
          )}
          {recording && recording.status === 'paused' && (
            <span
              className="room-rec-pill is-paused"
              role="status"
              aria-live="polite"
              title="التسجيل متوقف مؤقتًا"
            >
              <Pause size={12} aria-hidden="true" />
              <strong>متوقف مؤقتًا</strong>
              <span className="room-rec-timer" dir="ltr">{formatTimer(recording.elapsedSeconds)}</span>
            </span>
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
