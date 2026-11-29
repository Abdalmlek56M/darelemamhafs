import type { BoardPattern, DrawMode, RoomState, RoomStateChange } from '../live/roomState'

export const MODE_LABELS: Record<DrawMode, string> = {
  host: 'المضيف فقط',
  everyone: 'الجميع',
  selected: 'من يختارهم المضيف',
}

const PATTERN_LABELS: Record<BoardPattern, string> = { none: 'بدون', grid: 'مربعات', dots: 'نقاط' }

export function ModeSelect({ label, value, onChange }: { label: string; value: DrawMode; onChange: (mode: DrawMode) => void }) {
  return (
    <label className="room-field">
      <span>{label}</span>
      <select className="room-select" value={value} onChange={(e) => onChange(e.target.value as DrawMode)}>
        {(Object.keys(MODE_LABELS) as DrawMode[]).map((mode) => <option key={mode} value={mode}>{MODE_LABELS[mode]}</option>)}
      </select>
    </label>
  )
}

/** The host's choices for the whole board; everyone sees them. */
export default function BoardSettings({ state, onChange }: { state: RoomState; onChange: (change: RoomStateChange) => void }) {
  const { background, pattern, mode } = state.board
  const custom = background.startsWith('#') ? background : '#1e3a5f'

  return (
    <div className="room-board-settings" role="group" aria-label="إعدادات السبورة">
      <ModeSelect label="من يرسم على السبورة" value={mode} onChange={(drawMode) => onChange({ drawMode })} />
      <label className="room-field">
        <span>الخلفية</span>
        <select
          className="room-select"
          value={background.startsWith('#') ? 'custom' : background}
          onChange={(e) => onChange({ background: e.target.value === 'custom' ? custom : e.target.value })}
        >
          <option value="white">بيضاء</option>
          <option value="dark">داكنة</option>
          <option value="custom">لون مخصص</option>
        </select>
      </label>
      {background.startsWith('#') && (
        <label className="room-field">
          <span>لون الخلفية</span>
          <input type="color" value={custom} onChange={(e) => onChange({ background: e.target.value })} />
        </label>
      )}
      <label className="room-field">
        <span>النقش</span>
        <select className="room-select" value={pattern} onChange={(e) => onChange({ pattern: e.target.value as BoardPattern })}>
          {(Object.keys(PATTERN_LABELS) as BoardPattern[]).map((key) => <option key={key} value={key}>{PATTERN_LABELS[key]}</option>)}
        </select>
      </label>
    </div>
  )
}
