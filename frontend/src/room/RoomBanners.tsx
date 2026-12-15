import { Check, Volume2 } from 'lucide-react'
import RoomConnectionBanner from './RoomConnectionBanner'
import type { RoomLink } from './useRoomConnection'

type RecordingNotice = {
  mode: 'voice' | 'voice_screen'
  busy: boolean
  onAcknowledge: () => void
}

type Props = {
  link: RoomLink
  onRejoin: () => void
  audioBlocked: boolean
  onStartAudio?: () => void
  notice: string | null
  /** Present when the host's whiteboard is open and this viewer has it hidden. */
  onOpenBoard?: () => void
  /** Present for non-host participants who have not yet acknowledged an active recording. */
  recordingNotice?: RecordingNotice
}

/** The lasting messages under the top bar: connection, sound, recording notice, microphone and whiteboard. */
export default function RoomBanners({
  link, onRejoin, audioBlocked, onStartAudio, notice, onOpenBoard, recordingNotice,
}: Props) {
  return (
    <>
      <RoomConnectionBanner link={link} onRejoin={onRejoin} />

      {recordingNotice && (
        <div className="room-rec-banner" role="alert">
          <span>
            {recordingNotice.mode === 'voice_screen'
              ? 'يتم تسجيل الصوت ومشاركة الشاشة في هذه الحصة (بدون كاميرا). اضغط «موافق» للمتابعة.'
              : 'يتم تسجيل الصوت في هذه الحصة (بدون كاميرا). اضغط «موافق» لمشاركة صوتك في التسجيل.'}
          </span>
          <button
            type="button"
            className="primary-button compact-button"
            disabled={recordingNotice.busy}
            onClick={recordingNotice.onAcknowledge}
          >
            <Check size={15} /> موافق وأفهم
          </button>
        </div>
      )}

      {audioBlocked && onStartAudio && (
        <div className="room-audio-banner" role="alert">
          <span>المتصفح منع تشغيل الصوت تلقائيًا.</span>
          <button type="button" className="primary-button compact-button" onClick={onStartAudio}>
            <Volume2 size={15} /> اضغط لتفعيل الصوت
          </button>
        </div>
      )}

      {notice && (
        <div className="room-notice-banner" role="status" aria-live="polite">
          {notice}
        </div>
      )}

      {onOpenBoard && (
        <div className="room-wb-prompt" role="status">
          <span>السبورة المشتركة مفتوحة الآن</span>
          <button type="button" className="primary-button compact-button" onClick={onOpenBoard}>
            فتح السبورة
          </button>
        </div>
      )}
    </>
  )
}
