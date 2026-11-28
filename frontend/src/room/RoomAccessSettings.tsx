import type { LiveKitRoomInfo, RoomAccessMode, RoomAccessPatch } from './roomTypes'
import './room-guest.css'

/** The three entry choices a host sees; "guest" is a public room that also admits guests. */
type EntryChoice = RoomAccessMode | 'guest'

/** Who may enter, the waiting room and student screen sharing (host only, adult circles). */
export default function RoomAccessSettings({ room, onUpdateAccess }: {
  room: LiveKitRoomInfo
  onUpdateAccess: (patch: RoomAccessPatch) => void
}) {
  const guestsOpen = Boolean(room.guestAccess)
  const update = (patch: Partial<RoomAccessPatch>) => onUpdateAccess({
    accessMode: room.accessMode,
    guestAccess: guestsOpen,
    waitingRoomEnabled: room.waitingRoomEnabled,
    allowStudentScreenshare: room.allowStudentScreenshare,
    ...patch,
  })
  const choose = (choice: EntryChoice) => update(choice === 'guest'
    ? { accessMode: 'public', guestAccess: true }
    : { accessMode: choice, guestAccess: false })

  return (
    <div className="room-more-access">
      <strong>إعدادات الدخول</strong>
      <label className="room-field">
        <span>نوع الدخول</span>
        <select className="room-select" value={guestsOpen ? 'guest' : room.accessMode} onChange={(e) => choose(e.target.value as EntryChoice)}>
          <option value="private">أعضاء الحلقة فقط</option>
          <option value="public">عام (يتطلب حسابًا)</option>
          <option value="guest">عام بالرابط (بدون حساب)</option>
        </select>
      </label>
      {guestsOpen && (
        <p className="room-guest-note">أي شخص معه الرابط يطلب الدخول باسمه. الضيوف ينتظرون موافقتك دائمًا.</p>
      )}
      <label className="room-toggle-row">
        <input type="checkbox" checked={room.waitingRoomEnabled} onChange={(e) => update({ waitingRoomEnabled: e.target.checked })} />
        <span>غرفة الانتظار</span>
      </label>
      <label className="room-toggle-row">
        <input type="checkbox" checked={room.allowStudentScreenshare} onChange={(e) => update({ allowStudentScreenshare: e.target.checked })} />
        <span>السماح بمشاركة الشاشة للطلاب</span>
      </label>
    </div>
  )
}
