import { Lock, Radio, Users, Video } from 'lucide-react'
import { liveRoomsApi } from '../liveRooms/liveRoomsApi'
import { useLiveList } from '../liveRooms/useLiveList'

/** "The circle now": live rooms the signed-in person may see, one big enter button when they may join. */
export default function PortalLive() {
  const { rooms, failed, retry } = useLiveList(liveRoomsApi.home)
  return <section className="portal-card portal-live" aria-labelledby="portal-live-title" data-portal-section="live">
    <h2 id="portal-live-title"><Radio size={20} aria-hidden="true" /> الحلقة دلوقتي</h2>
    {rooms === null && !failed && <p className="portal-muted" role="status">بنتأكد من الحلقات المباشرة…</p>}
    {failed && <div role="alert" className="portal-muted"><p>مقدرناش نحمّل الحلقات. اتأكد من النت.</p><button type="button" className="portal-btn secondary" onClick={retry}>حاول تاني</button></div>}
    {rooms?.length === 0 && <p className="portal-muted">مفيش حلقة مباشرة دلوقتي. هتظهر هنا أول ما تبدأ.</p>}
    {rooms && rooms.length > 0 && <ul className="portal-rooms">
      {rooms.map((room, i) => {
        const locked = !room.canEnter || !room.joinPath
        return <li key={room.joinPath ?? `${room.title}-${i}`}>
          <div><strong>{room.title}</strong><small>{room.circleName} · <Users size={12} aria-hidden="true" /> {room.participants}</small></div>
          {locked
            ? <span className="portal-lock"><Lock size={15} aria-hidden="true" /> للمسجّلين في الحلقة</span>
            : <a className="portal-btn" href={room.joinPath!}><Video size={18} aria-hidden="true" /> ادخل الحلقة</a>}
        </li>
      })}
    </ul>}
  </section>
}
