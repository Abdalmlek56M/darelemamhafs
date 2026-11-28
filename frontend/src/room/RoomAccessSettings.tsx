import type { LiveKitRoomInfo, RoomAccessMode, RoomAccessPatch } from './roomTypes'

/** Who may enter, the waiting room and student screen sharing (host only, adult circles). */
export default function RoomAccessSettings({ room, onUpdateAccess }: {
  room: LiveKitRoomInfo
  onUpdateAccess: (patch: RoomAccessPatch) => void
}) {
  const update = (patch: Partial<RoomAccessPatch>) => onUpdateAccess({
    accessMode: room.accessMode,
    waitingRoomEnabled: room.waitingRoomEnabled,
    allowStudentScreenshare: room.allowStudentScreenshare,
    ...patch,
  })

  return (
    <div className="room-more-access">
      <strong>إعدادات الدخول</strong>
      <label className="room-field">
        <span>نوع الدخول</span>
        <select className="room-select" value={room.accessMode} onChange={(e) => update({ accessMode: e.target.value as RoomAccessMode })}>
          <option value="private">أعضاء الحلقة فقط</option>
          <option value="public">عام (يتطلب حسابًا)</option>
        </select>
      </label>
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
