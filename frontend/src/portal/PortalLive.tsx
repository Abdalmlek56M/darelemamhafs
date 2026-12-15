import { Lock, Radio, Users, Video } from 'lucide-react'
import { liveRoomsApi } from '../liveRooms/liveRoomsApi'
import { useLiveList } from '../liveRooms/useLiveList'
import { useLocale } from '../i18n'

/** "The circle now": live rooms the signed-in person may see, one big enter button when they may join. */
export default function PortalLive() {
  const { tr } = useLocale()
  const { rooms, failed, retry } = useLiveList(liveRoomsApi.home)
  return <section className="portal-card portal-live" aria-labelledby="portal-live-title" data-portal-section="live">
    <h2 id="portal-live-title"><Radio size={20} aria-hidden="true" /> {tr('الحلقة دلوقتي', 'Live Circle Now')}</h2>
    {rooms === null && !failed && <p className="portal-muted" role="status">{tr('بنتأكد من الحلقات المباشرة…', 'Checking live circles…')}</p>}
    {failed && <div role="alert" className="portal-muted"><p>{tr('مقدرناش نحمّل الحلقات. اتأكد من النت.', 'Unable to load live circles. Please check your connection.')}</p><button type="button" className="portal-btn secondary" onClick={retry}>{tr('حاول تاني', 'Try again')}</button></div>}
    {rooms?.length === 0 && <p className="portal-muted">{tr('مفيش حلقة مباشرة دلوقتي. هتظهر هنا أول ما تبدأ.', 'No live circle right now. It will appear here as soon as it starts.')}</p>}
    {rooms && rooms.length > 0 && <ul className="portal-rooms">
      {rooms.map((room, i) => {
        const locked = !room.canEnter || !room.joinPath
        return <li key={room.joinPath ?? `${room.title}-${i}`}>
          <div><strong>{room.title}</strong><small>{room.circleName} · <Users size={12} aria-hidden="true" /> {room.participants}</small></div>
          {locked
            ? <span className="portal-lock"><Lock size={15} aria-hidden="true" /> {tr('للمسجّلين في الحلقة', 'Circle members only')}</span>
            : <a className="portal-btn" href={room.joinPath!}><Video size={18} aria-hidden="true" /> {tr('ادخل الحلقة', 'Join Circle')}</a>}
        </li>
      })}
    </ul>}
  </section>
}
