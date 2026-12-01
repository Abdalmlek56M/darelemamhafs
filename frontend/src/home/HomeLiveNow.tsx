import { Lock, Radio, Users, Video } from 'lucide-react'
import { liveRoomsApi, type HomeLiveRoom } from '../liveRooms/liveRoomsApi'
import { useLiveList } from '../liveRooms/useLiveList'

function LiveCard({ room }: { room: HomeLiveRoom }) {
  const locked = !room.canEnter || !room.joinPath
  return (
    <li className={`home-live-card${locked ? ' is-locked' : ''}`}>
      <div className="home-live-top">
        <span className="home-live-badge"><span aria-hidden="true" /> مباشر</span>
        <small><Users size={13} aria-hidden="true" /> {room.participants}</small>
      </div>
      <strong>{room.title}</strong>
      <small>{room.circleName}</small>
      {locked
        ? <p className="home-live-locked"><Lock size={15} aria-hidden="true" /> الدخول لأعضاء الحلقة</p>
        : <a className="home-live-enter" href={room.joinPath!}><Video size={16} aria-hidden="true" /> دخول</a>}
    </li>
  )
}

/** The rooms the administration chose to show, while they are live. */
export default function HomeLiveNow() {
  const { rooms, failed, retry } = useLiveList(liveRoomsApi.home)
  return (
    <section className="home-live" id="live" aria-labelledby="home-live-title">
      <div className="home-section-head">
        <h2 id="home-live-title"><Radio size={20} aria-hidden="true" /> مباشر الآن</h2>
        <p>حلقات الدار المنعقدة في هذه اللحظة.</p>
      </div>
      {rooms === null && !failed && <p className="home-live-empty" role="status">جارٍ التحقق من الحلقات المباشرة…</p>}
      {failed && <div className="home-live-empty" role="alert"><p>تعذر تحميل الحلقات المباشرة. تأكد من الاتصال بالإنترنت.</p><button type="button" className="secondary-button" onClick={retry}>حاول تاني</button></div>}
      {rooms?.length === 0 && (
        <p className="home-live-empty">لا توجد حلقات مباشرة الآن. تظهر هنا فور انعقادها.</p>
      )}
      {rooms && rooms.length > 0 && (
        <ul className="home-live-grid">
          {rooms.map((room, index) => <LiveCard key={room.joinPath ?? `${room.title}-${index}`} room={room} />)}
        </ul>
      )}
    </section>
  )
}
