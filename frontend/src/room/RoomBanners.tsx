import { Volume2 } from 'lucide-react'
import RoomConnectionBanner from './RoomConnectionBanner'
import type { RoomLink } from './useRoomConnection'

type Props = {
  link: RoomLink
  onRejoin: () => void
  audioBlocked: boolean
  onStartAudio?: () => void
  notice: string | null
  /** Present when the host's whiteboard is open and this viewer has it hidden. */
  onOpenBoard?: () => void
}

/** The lasting messages under the top bar: connection, sound, microphone and whiteboard. */
export default function RoomBanners({ link, onRejoin, audioBlocked, onStartAudio, notice, onOpenBoard }: Props) {
  return (
    <>
      <RoomConnectionBanner link={link} onRejoin={onRejoin} />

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
