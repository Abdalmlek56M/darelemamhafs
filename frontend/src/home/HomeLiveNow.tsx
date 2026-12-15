import { Lock, Radio, Users, Video } from 'lucide-react'
import { liveRoomsApi, type HomeLiveRoom } from '../liveRooms/liveRoomsApi'
import { useLiveList } from '../liveRooms/useLiveList'
import { useLocale } from '../i18n'

function LiveCard({ room }: { room: HomeLiveRoom }) {
  const { t } = useLocale()
  const locked = !room.canEnter || !room.joinPath
  return (
    <li className={`home-live-card${locked ? ' is-locked' : ''}`}>
      <div className="home-live-top">
        <span className="home-live-badge"><span aria-hidden="true" /> {t('home.live.badge')}</span>
        <small><Users size={13} aria-hidden="true" /> {room.participants}</small>
      </div>
      <strong>{room.title}</strong>
      <small>{room.circleName}</small>
      {locked
        ? <p className="home-live-locked"><Lock size={15} aria-hidden="true" /> {t('home.live.locked')}</p>
        : <a className="home-live-enter" href={room.joinPath!}><Video size={16} aria-hidden="true" /> {t('home.live.enter')}</a>}
    </li>
  )
}

/** The rooms the administration chose to show, while they are live. */
export default function HomeLiveNow() {
  const { t } = useLocale()
  const { rooms, failed, retry } = useLiveList(liveRoomsApi.home)
  if (rooms?.length === 0 && !failed) return null
  return (
    <section className="home-live" id="live" aria-labelledby="home-live-title">
      <div className="home-section-head">
        <h2 id="home-live-title"><Radio size={20} aria-hidden="true" /> {t('home.live.title')}</h2>
        <p>{t('home.live.subtitle')}</p>
      </div>
      {rooms === null && !failed && <p className="home-live-empty" role="status">{t('home.live.checking')}</p>}
      {failed && <div className="home-live-empty" role="alert"><p>{t('home.live.failed')}</p><button type="button" className="secondary-button" onClick={retry}>{t('home.live.retry')}</button></div>}
      {rooms?.length === 0 && (
        <p className="home-live-empty">{t('home.live.empty')}</p>
      )}
      {rooms && rooms.length > 0 && (
        <ul className="home-live-grid">
          {rooms.map((room, index) => <LiveCard key={room.joinPath ?? `${room.title}-${index}`} room={room} />)}
        </ul>
      )}
    </section>
  )
}
