import { Users, Video } from 'lucide-react'
import { liveRoomsApi } from './liveRoomsApi'
import { useLiveList } from './useLiveList'
import './liveRooms.css'

/** For teachers and administration: the rooms that are live now. Hidden when none is. */
export default function LiveRoomsPanel() {
  const { rooms } = useLiveList(liveRoomsApi.staff)
  if (!rooms || rooms.length === 0) return null
  return (
    <section className="live-panel" aria-label="الغرف المباشرة الآن">
      <h3><span className="live-dot" aria-hidden="true" /> مباشر الآن ({rooms.length})</h3>
      <ul>
        {rooms.map((room) => (
          <li key={room.joinPath}>
            <div>
              <strong>{room.title}</strong>
              <small>{room.circleName} · <Users size={12} aria-hidden="true" /> {room.participants} متصل</small>
            </div>
            <a className="live-join" href={room.joinPath}><Video size={15} aria-hidden="true" /> انضمام</a>
          </li>
        ))}
      </ul>
    </section>
  )
}
