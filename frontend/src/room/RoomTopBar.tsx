import { useState } from 'react'
import { useBackGuard } from '../lib/urlTab'
import { LogOut, Pause, PhoneOff, ShieldAlert, Volume2 } from 'lucide-react'
import type { LiveKitRoomInfo } from './roomTypes'
import type { RecordingMode, RecordingStatus } from './live/roomState'
import TourLauncher from '../tour/TourLauncher'
import { roomTour } from '../tour/data/room'
import RoomConfirmDialog from './RoomConfirmDialog'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'

export type TopBarRecording = {
  status: RecordingStatus
  mode: RecordingMode
  elapsedSeconds: number
}

type Props = {
  room: LiveKitRoomInfo
  recording?: TopBarRecording
  onOpenAudioSettings?: () => void
  audioBoosted?: boolean
  onLeave: () => void
  /** Present for the host only. */
  onEndRoom?: () => void
}

function formatTimer(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function RoomTopBar({ room, recording, onOpenAudioSettings, audioBoosted = false, onLeave, onEndRoom }: Props) {
  const { tr } = useLocale()
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  // Phone Back (or a slip of the thumb on the leave button) asks first instead of dropping out of the class.
  useBackGuard(true, () => setConfirmLeave(true))
  const recModeLabel = recording?.mode === 'voice_screen' ? tr('صوت وشاشة', 'Audio & Screen') : tr('صوت', 'Audio')
  return (
    <>
      <header className="room-topbar">
        <div className="room-title-group">
          <h1>{room.title}</h1>
          {room.isChildren && (
            <span className="status-pill"><ShieldAlert size={13} /> {tr('حلقة أطفال', 'Children Circle')}</span>
          )}
          {recording && recording.status === 'recording' && (
            <span
              className="room-rec-pill is-live"
              role="status"
              aria-live="polite"
              title={tr(`جاري تسجيل ${recModeLabel}`, `Recording ${recModeLabel}`)}
            >
              <span className="room-rec-pulse" aria-hidden="true" />
              <strong>{tr('يُسجَّل', 'REC')}</strong>
              <span className="room-rec-meta">{recModeLabel}</span>
              <span className="room-rec-timer" dir="ltr">{formatTimer(recording.elapsedSeconds)}</span>
            </span>
          )}
          {recording && recording.status === 'paused' && (
            <span
              className="room-rec-pill is-paused"
              role="status"
              aria-live="polite"
              title={tr('التسجيل متوقف مؤقتًا', 'Recording paused')}
            >
              <Pause size={12} aria-hidden="true" />
              <strong>{tr('متوقف مؤقتًا', 'Paused')}</strong>
              <span className="room-rec-timer" dir="ltr">{formatTimer(recording.elapsedSeconds)}</span>
            </span>
          )}
        </div>
        <div className="room-top-actions">
          {onOpenAudioSettings && (
            <button
              type="button"
              className={`secondary-button compact-button${audioBoosted ? ' is-audio-boosted' : ''}`}
              aria-label={tr('إعدادات الصوت والسماعة', 'Audio & Speaker Settings')}
              title={tr('إعدادات الصوت والسماعة', 'Audio & Speaker Settings')}
              onClick={onOpenAudioSettings}
            >
              <Volume2 size={16} />
              <span className="room-desktop-only">{tr('الصوت', 'Audio')}</span>
            </button>
          )}
          <LanguageToggle compact />
          <TourLauncher tour={roomTour} userId="device" className="compact-button" />
          <button type="button" data-tour="room.leave" className="secondary-button compact-button" onClick={() => setConfirmLeave(true)}>
            <LogOut size={15} /> {tr('مغادرة', 'Leave')}
          </button>
          {onEndRoom && (
            <>
              <span className="room-top-divider" aria-hidden="true" />
              <button type="button" data-tour="room.end" className="room-end-btn" onClick={() => setConfirmEnd(true)}>
                <PhoneOff size={15} /> {tr('إنهاء للجميع', 'End for All')}
              </button>
            </>
          )}
        </div>
      </header>

      {confirmLeave && (
        <RoomConfirmDialog
          title={tr('مغادرة الغرفة؟', 'Leave the room?')}
          message={tr('ستخرج من الغرفة ويمكنك العودة إليها من نفس الرابط.', 'You will leave the room and can rejoin anytime from the same link.')}
          confirmLabel={tr('مغادرة', 'Leave')}
          cancelLabel={tr('البقاء', 'Stay')}
          onCancel={() => setConfirmLeave(false)}
          onConfirm={() => { setConfirmLeave(false); onLeave() }}
        />
      )}

      {confirmEnd && (
        <RoomConfirmDialog
          title={tr('إنهاء الاجتماع للجميع؟', 'End meeting for everyone?')}
          message={tr('سيتم إخراج جميع المشاركين وإغلاق الغرفة نهائيًا. لا يمكن التراجع عن هذا الإجراء.', 'All participants will be disconnected and the room will close permanently. This cannot be undone.')}
          confirmLabel={tr('إنهاء للجميع', 'End for All')}
          onCancel={() => setConfirmEnd(false)}
          onConfirm={() => { setConfirmEnd(false); onEndRoom?.() }}
        />
      )}
    </>
  )
}
