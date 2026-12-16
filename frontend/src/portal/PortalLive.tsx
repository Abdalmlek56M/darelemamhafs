import { Lock, Radio, Users, Video } from 'lucide-react'
import { liveRoomsApi } from '../liveRooms/liveRoomsApi'
import { useLiveList } from '../liveRooms/useLiveList'
import { useLocale } from '../i18n'

/** "The circle now": live rooms the signed-in person may see, one big enter button when they may join. */
export default function PortalLive() {
  const { tr } = useLocale()
  const { rooms, failed, retry } = useLiveList(liveRoomsApi.home)
  const hasLive = Boolean(rooms && rooms.length > 0)
  return <section className={`portal-card portal-live${hasLive ? ' has-live' : ''}`} aria-labelledby="portal-live-title" data-portal-section="live">
    <h2 id="portal-live-title">
      {hasLive && <span className="portal-live-dot" aria-hidden="true" />}
      <Radio size={20} aria-hidden="true" /> {tr('مباشر الآن في الدار', 'Live now at the academy')}
    </h2>
    {hasLive && <p className="member-room-hint">{tr('الغرف المتاحة لحسابك، وقد تشمل حلقات أخرى.', 'Rooms shown for your account may include other circles.')}</p>}
    {rooms === null && !failed && <p className="portal-muted" role="status">{tr('جارٍ التحقق من الحلقات المباشرة…', 'Checking live circles…')}</p>}
    {failed && <div role="alert" className="portal-muted"><p>{tr('تعذّر تحميل الحلقات المباشرة. يُرجى التحقق من الاتصال.', 'Unable to load live circles. Please check your connection.')}</p><button type="button" className="portal-btn secondary" onClick={retry}>{tr('إعادة المحاولة', 'Try again')}</button></div>}
    {rooms?.length === 0 && <p className="portal-muted">{tr('لا توجد حلقة مباشرة الآن. ستظهر هنا فور بدئها.', 'No live circle right now. It will appear here as soon as it starts.')}</p>}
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
