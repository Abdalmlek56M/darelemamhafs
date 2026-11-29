import { ModeSelect } from './board/BoardSettings'
import type { RoomState, RoomStateChange } from './live/roomState'

export type HostSettings = { state: RoomState; onChange: (change: RoomStateChange) => void }

/** Rules that apply to everyone during this meeting (host only). */
export default function RoomHostSettings({ state, onChange }: HostSettings) {
  return (
    <div className="room-more-access">
      <strong>إعدادات الاجتماع</strong>
      <label className="room-toggle-row">
        <input type="checkbox" checked={state.chat.locked} onChange={(e) => onChange({ chatLocked: e.target.checked })} />
        <span>إغلاق المحادثة للمشاركين (قراءة فقط)</span>
      </label>
      <ModeSelect label="من يرسم على السبورة" value={state.board.mode} onChange={(drawMode) => onChange({ drawMode })} />
      <ModeSelect label="من يرسم فوق الشاشة المشتركة" value={state.annotateMode} onChange={(annotateMode) => onChange({ annotateMode })} />
    </div>
  )
}
