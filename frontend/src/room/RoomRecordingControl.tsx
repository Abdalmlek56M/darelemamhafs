import { useEffect, useRef, useState } from 'react'
import { Circle, Mic, MonitorUp, Pause, Play, Square } from 'lucide-react'
import type { RoomRecordingViewState } from './useRoomRecording'
import RoomConfirmDialog from './RoomConfirmDialog'

type Props = {
  recording: RoomRecordingViewState
  /** Render as stacked buttons inside the "More" sheet on narrow screens. */
  compact?: boolean
  onActionDone?: () => void
}

/**
 * Host controls for LiveKit recording: Start (Voice / Voice + Screen), Pause, Resume, and Stop.
 * Stop asks for confirmation so a mis-tap never cuts an active class recording.
 */
export default function RoomRecordingControl({ recording, compact = false, onActionDone }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmStop, setConfirmStop] = useState(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) return
    const closeOnOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setMenuOpen(false)
    }
    const closeOnEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutside)
    document.addEventListener('keydown', closeOnEsc)
    return () => {
      document.removeEventListener('mousedown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEsc)
    }
  }, [menuOpen])

  if (!recording.canConfigure || !recording.enabled) return null

  const startWith = (mode: 'voice' | 'voice_screen') => {
    setMenuOpen(false)
    void recording.start(mode)
    onActionDone?.()
  }

  const doStop = () => {
    setConfirmStop(false)
    void recording.stop()
    onActionDone?.()
  }

  if (compact) {
    return (
      <div className="room-more-access room-rec-sheet">
        <strong>التحكم في تسجيل الحصة</strong>
        {recording.status === 'off' && (
          <div className="room-more-grid">
            <button
              type="button"
              className="secondary-button room-rec-start-btn"
              disabled={recording.busy}
              onClick={() => startWith('voice')}
            >
              <Mic size={16} /> بدء تسجيل الصوت
            </button>
            <button
              type="button"
              className="secondary-button room-rec-start-btn"
              disabled={recording.busy}
              onClick={() => startWith('voice_screen')}
            >
              <MonitorUp size={16} /> الصوت والشاشة
            </button>
          </div>
        )}
        {recording.status === 'recording' && (
          <div className="room-more-grid">
            <button
              type="button"
              className="secondary-button room-rec-pause-btn"
              disabled={recording.busy}
              onClick={() => { void recording.pause(); onActionDone?.() }}
            >
              <Pause size={16} /> إيقاف مؤقت
            </button>
            <button
              type="button"
              className="secondary-button room-rec-stop-btn"
              disabled={recording.busy}
              onClick={() => setConfirmStop(true)}
            >
              <Square size={15} /> إيقاف وحفظ
            </button>
          </div>
        )}
        {recording.status === 'paused' && (
          <div className="room-more-grid">
            <button
              type="button"
              className="primary-button room-rec-resume-btn"
              disabled={recording.busy}
              onClick={() => { void recording.resume(); onActionDone?.() }}
            >
              <Play size={16} /> استئناف التسجيل
            </button>
            <button
              type="button"
              className="secondary-button room-rec-stop-btn"
              disabled={recording.busy}
              onClick={() => setConfirmStop(true)}
            >
              <Square size={15} /> إيقاف وحفظ
            </button>
          </div>
        )}
        {confirmStop && (
          <RoomConfirmDialog
            title="إيقاف التسجيل وحفظه؟"
            message="سيُغلق التسجيل الحالي ويُجهَّز للاستماع والتحميل من صفحة التسجيلات."
            confirmLabel="إيقاف وحفظ"
            cancelLabel="متابعة التسجيل"
            onCancel={() => setConfirmStop(false)}
            onConfirm={doStop}
          />
        )}
      </div>
    )
  }

  return (
    <div className="room-rec-wrap room-desktop-only" ref={wrapRef}>
      {recording.status === 'off' && (
        <>
          <button
            type="button"
            className="room-ctrl-btn secondary-button room-rec-start-btn"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={recording.busy}
            onClick={() => setMenuOpen((v) => !v)}
            title="بدء تسجيل الحصة"
          >
            <Circle size={14} className="room-rec-dot-icon" />
            <span>تسجيل</span>
          </button>

          {menuOpen && (
            <div className="room-rec-menu" role="menu" aria-label="اختر نوع التسجيل">
              <button type="button" role="menuitem" onClick={() => startWith('voice')}>
                <Mic size={16} />
                <div>
                  <strong>تسجيل الصوت فقط</strong>
                  <small>خفيف وسريع — مناسب للتسميع والحفظ</small>
                </div>
              </button>
              <button type="button" role="menuitem" onClick={() => startWith('voice_screen')}>
                <MonitorUp size={16} />
                <div>
                  <strong>الصوت ومشاركة الشاشة</strong>
                  <small>يحفظ الصوت مع الشاشة المشتركة (بدون كاميرا)</small>
                </div>
              </button>
            </div>
          )}
        </>
      )}

      {recording.status === 'recording' && (
        <div className="room-rec-active-group" role="group" aria-label="التحكم في التسجيل الجاري">
          <button
            type="button"
            className="room-ctrl-btn secondary-button room-rec-pause-btn"
            disabled={recording.busy}
            onClick={() => void recording.pause()}
            title="إيقاف التسجيل مؤقتًا"
          >
            <Pause size={16} />
            <span>إيقاف مؤقت</span>
          </button>
          <button
            type="button"
            className="room-ctrl-btn secondary-button room-rec-stop-btn"
            disabled={recording.busy}
            onClick={() => setConfirmStop(true)}
            title="إنهاء التسجيل وحفظه"
          >
            <Square size={14} />
            <span>إيقاف</span>
          </button>
        </div>
      )}

      {recording.status === 'paused' && (
        <div className="room-rec-active-group" role="group" aria-label="التسجيل متوقف مؤقتًا">
          <button
            type="button"
            className="room-ctrl-btn primary-button room-rec-resume-btn"
            disabled={recording.busy}
            onClick={() => void recording.resume()}
            title="استئناف التسجيل"
          >
            <Play size={16} />
            <span>استئناف</span>
          </button>
          <button
            type="button"
            className="room-ctrl-btn secondary-button room-rec-stop-btn"
            disabled={recording.busy}
            onClick={() => setConfirmStop(true)}
            title="إنهاء التسجيل وحفظه"
          >
            <Square size={14} />
            <span>إيقاف</span>
          </button>
        </div>
      )}

      {confirmStop && (
        <RoomConfirmDialog
          title="إيقاف التسجيل وحفظه؟"
          message="سيُغلق التسجيل الحالي ويُجهَّز للاستماع والتحميل من صفحة التسجيلات."
          confirmLabel="إيقاف وحفظ"
          cancelLabel="متابعة التسجيل"
          onCancel={() => setConfirmStop(false)}
          onConfirm={doStop}
        />
      )}
    </div>
  )
}
