import { Bell, CalendarDays, History, LogOut, MessageSquare, Play, Users, Wallet } from 'lucide-react'
import type { EarningsResponse, Slot, TodayResponse } from './teacherTypes'
import TourLauncher from '../tour/TourLauncher'
import { teacherTour } from '../tour/data/teacher'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
import { formatTime12 } from '../lib/dates'
import { localDate, money, timeRange } from './teacherFormat'
import { dayProgress } from './dayProgress'
import LiveRoomsPanel from '../liveRooms/LiveRoomsPanel'

type Props = {
  today: TodayResponse | null
  earnings: EarningsResponse | null
  loading: boolean
  error: string | null
  onRefresh: () => void
  onStart: (slot: Slot) => void
  onOpenLive: (sessionId: string) => void
  onOpenRoster: (sessionId: string) => void
  onNotifications: () => void
  onSubscriptions: () => void
  onCalendar: () => void
  onHistory: () => void
  /** Leave and time-correction requests; shown only when the account may send them. */
  onRequests?: () => void
  onLogout: () => void
  canSubscriptions: boolean
  canEarnings: boolean
  unread: number
  /** The signed-in account id: the guided tour remembers its progress per person. */
  tourUserId?: string
}

function SlotStatus({ slot }: { slot: Slot }) {
  const { tr } = useLocale()
  if (slot.sessionStatus === 'in_progress') return <span className="t-badge t-badge-live">{tr('جارية الآن', 'Live Now')}</span>
  if (slot.sessionStatus === 'awaiting_attendance') return <span className="t-badge t-badge-gold">{tr('بانتظار الحضور', 'Awaiting Attendance')}</span>
  if (slot.sessionStatus === 'completed') return <span className="t-badge t-badge-ok">{tr('تم تسجيلها', 'Completed')}</span>
  if (slot.isCurrent) return <span className="t-badge t-badge-live">{tr('وقت الحلقة', 'Starting Now')}</span>
  if (slot.isNext) return <span className="t-badge">{tr('القادمة', 'Up Next')}</span>
  if (slot.canStart) return <span className="t-badge t-badge-muted">{tr('لم تُسجل', 'Not Logged')}</span>
  return <span className="t-badge t-badge-muted">{tr('لم تبدأ', 'Upcoming')}</span>
}

function SlotAction({ slot, onStart, onOpenLive, onOpenRoster }: Pick<Props, 'onStart' | 'onOpenLive' | 'onOpenRoster'> & { slot: Slot }) {
  const { tr } = useLocale()
  if (slot.sessionId && slot.sessionStatus === 'in_progress') {
    return <button className="t-primary" onClick={() => onOpenLive(slot.sessionId!)}><Play size={17} /> {tr('فتح الحلقة الجارية', 'Open Live Session')}</button>
  }
  if (slot.sessionId && slot.sessionStatus === 'awaiting_attendance') {
    return <button className="t-primary" onClick={() => onOpenRoster(slot.sessionId!)}><Users size={17} /> {tr('إكمال حضور الطلاب', 'Complete Attendance')}</button>
  }
  if (slot.sessionStatus === 'completed') {
    return <button className="t-secondary" disabled>{tr('تم تسجيل الحلقة', 'Session Logged')}</button>
  }
  if (!slot.canStart) {
    return <button className="t-secondary" disabled>{tr('تبدأ', 'Starts')} {formatTime12(slot.startsAt)}</button>
  }
  return <button className="t-primary" onClick={() => onStart(slot)}><Play size={17} /> {tr('بدء الحصة', 'Start Session')}</button>
}

export default function TeacherHome({
  today, earnings, loading, error, onRefresh, onStart, onOpenLive, onOpenRoster,
  onNotifications, onSubscriptions, onCalendar, onHistory, onRequests, onLogout, canSubscriptions, canEarnings, unread, tourUserId,
}: Props) {
  const { isEn, tr } = useLocale()
  if (loading && !today) return <div className="t-empty">{tr('جارٍ تحميل حلقاتك…', 'Loading your circles…')}</div>
  if (error) return <div className="t-error-card"><p>{error}</p><button className="t-secondary" onClick={onRefresh}>{tr('إعادة المحاولة', 'Try Again')}</button></div>

  const slots = today?.slots ?? []
  const current = slots.find((slot) => slot.isCurrent || slot.sessionStatus === 'in_progress')
    ?? slots.find((slot) => slot.sessionStatus === 'awaiting_attendance')
    ?? slots.find((slot) => slot.isNext)
    ?? [...slots].reverse().find((slot) => !slot.sessionId && slot.sessionStatus !== 'completed')
  const rest = slots.filter((slot) => slot.id !== current?.id)
  const restTitle = current?.isCurrent || current?.isNext ? tr('باقي اليوم', 'Rest of Today') : tr('حلقات أخرى اليوم', 'Other Circles Today')
  const sessionsLabel = (count: number) => isEn ? (count === 1 ? '1 session' : `${count} sessions`) : (count === 1 ? 'حلقة واحدة' : `${count} حلقات`)
  const name = today?.teacher.name ?? ''
  const progress = dayProgress(slots)

  return (
    <div className="t-page">
      <header className="t-header">
        <div>
          <span className="t-eyebrow">{today ? localDate(today.date) : tr('اليوم', 'Today')}</span>
          <h1>{isEn ? `As-salamu alaykum, ${name || 'Welcome'}` : `السلام عليكم، ${name ? `أ/ ${name}` : 'مرحبًا'}`}</h1>
          <p className="t-muted">{tr('حلقاتك اليوم — كل شيء في مكان واحد.', 'Your sessions today — everything in one place.')}</p>
        </div>
        <div className="t-header-actions">
          <TourLauncher tour={teacherTour} userId={tourUserId} auto />
          <LanguageToggle compact />
          <ThemeToggle className="t-icon-button" />
          <button className="t-icon-button" aria-label={tr('التنبيهات', 'Notifications')} onClick={onNotifications}>
            <Bell size={19} />
            {unread > 0 && <em>{unread > 99 ? '99+' : unread}</em>}
          </button>
          <button className="t-icon-button" aria-label={tr('تسجيل الخروج', 'Sign Out')} onClick={onLogout}><LogOut size={18} /></button>
        </div>
      </header>

      <LiveRoomsPanel />

      <div className="t-home-grid">
        <div className="t-home-primary">
          {progress.total > 0 && (
            <section className="t-progress" aria-label={tr('تقدّم اليوم', 'Today progress')} data-tour="teacher.home.progress">
              <div className="t-progress-head"><strong>{tr('تقدّم اليوم', "Today's Progress")}</strong><span>{tr(`${progress.done} من ${progress.total} مكتملة`, `${progress.done} of ${progress.total} completed`)}</span></div>
              <div className="t-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-label={tr('نسبة الحلقات المكتملة', 'Completed sessions percentage')}><i style={{ width: progress.percent + '%' }} /></div>
              <div className="t-chip-row">
                {progress.running > 0 && <span className="t-chip t-chip-ok">{tr(`${progress.running} جارية`, `${progress.running} live`)}</span>}
                {progress.awaiting > 0 && <span className="t-chip t-chip-warn">{tr(`${progress.awaiting} بانتظار الحضور`, `${progress.awaiting} awaiting attendance`)}</span>}
                {progress.remaining > 0 && <span className="t-chip">{tr(`${progress.remaining} متبقية`, `${progress.remaining} remaining`)}</span>}
              </div>
            </section>
          )}
          {slots.length === 0 && <div className="t-empty">{tr('لا توجد حلقات مجدولة اليوم.', 'No sessions scheduled today.')}</div>}
          {slots.length > 0 && !current && <div className="t-empty">{tr('انتهت حلقات اليوم بحمد الله.', "All today's sessions are complete.")}</div>}

          {current && (
            <article className="t-live-card" data-tour="teacher.home.current">
              <div className="t-live-head"><SlotStatus slot={current} /></div>
              <h2>{current.circleName}</h2>
              <p className="t-muted">{timeRange(current.startsAt, current.endsAt)} · {current.studentCount} طالب/ة</p>
              <div className="t-chip-row">
                {current.lateMinutes > 0 && <span className="t-chip t-chip-warn">بدأت متأخرة {current.lateMinutes} د</span>}
                {current.overtimeMinutes > 0 && <span className="t-chip t-chip-warn">الوقت + {current.overtimeMinutes} د</span>}
                {current.undertimeMinutes > 0 && <span className="t-chip">انتهت قبل الموعد {current.undertimeMinutes} د</span>}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <SlotAction slot={current} onStart={onStart} onOpenLive={onOpenLive} onOpenRoster={onOpenRoster} />
                <a className="t-secondary" href={`/circle/${current.circleId}`} style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <MessageSquare size={16} /> {tr('مساحة الحلقة', 'Circle Hub')}
                </a>
              </div>
            </article>
          )}

          {rest.length > 0 && (
            <>
              <div className="t-section-title t-home-rest-title"><strong>{restTitle}</strong><span>{sessionsLabel(rest.length)}</span></div>
              <div className="t-list t-home-rest-list">
                {rest.map((slot) => (
                  <div className="t-row" key={slot.id}>
                    <span className={`t-dot ${slot.sessionStatus === 'in_progress' ? 'is-live' : ''}`} />
                    <div className="t-row-copy">
                      <strong>{slot.circleName}</strong>
                      <small>{timeRange(slot.startsAt, slot.endsAt)} · {slot.studentCount} طالب/ة</small>
                    </div>
                    <a className="t-text-button" href={`/circle/${slot.circleId}`} style={{ textDecoration: 'none' }}>مساحة الحلقة</a>
                    {slot.sessionId && slot.sessionStatus === 'in_progress'
                      ? <button className="t-text-button" onClick={() => onOpenLive(slot.sessionId!)}>فتح</button>
                      : slot.sessionId && slot.sessionStatus === 'awaiting_attendance'
                        ? <button className="t-text-button" onClick={() => onOpenRoster(slot.sessionId!)}>إكمال</button>
                        : !slot.sessionId && slot.sessionStatus !== 'completed' && slot.canStart
                          ? <button className="t-text-button" onClick={() => onStart(slot)}>بدء</button>
                          : !slot.sessionId && slot.sessionStatus !== 'completed'
                            ? <span className="t-badge t-badge-muted">تبدأ {formatTime12(slot.startsAt)}</span>
                            : <SlotStatus slot={slot} />}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <aside className="t-home-rail">
          <div className="t-stat-grid" style={{ gridTemplateColumns: canEarnings ? undefined : '1fr' }}>
            {canEarnings && (
              <div className="t-stat">
                <Wallet size={19} />
                <span>{tr('مستحق الشهر', 'Monthly Earnings')}</span>
                <strong>{money(earnings?.totals.payable)}</strong>
                <small>{tr(`${earnings?.totals.sessions ?? 0} حلقة · ${earnings?.totals.minutes ?? 0} دقيقة`, `${earnings?.totals.sessions ?? 0} sessions · ${earnings?.totals.minutes ?? 0} min`)}</small>
              </div>
            )}
            <div className="t-stat">
              <CalendarDays size={19} />
              <span>{tr('حلقات اليوم', "Today's Sessions")}</span>
              <strong>{slots.length}</strong>
              <small>{tr(`${slots.filter((slot) => slot.sessionStatus === 'completed').length} مكتملة`, `${slots.filter((slot) => slot.sessionStatus === 'completed').length} completed`)}</small>
            </div>
          </div>

          {canSubscriptions && (
            <button className="t-link-card" onClick={onSubscriptions}>
              <span><Wallet size={18} /> {tr('اشتراكات طلابي', 'My Students’ Subscriptions')}</span>
              <small>{tr('متابعة حالة اشتراكات طلابك', 'Track your students’ subscription status')}</small>
            </button>
          )}

          <div className="t-section-title t-home-quick-title"><strong>{tr('تقويمك وسجلك', 'Calendar & History')}</strong></div>
          <div className="t-quick-grid">
            <button onClick={onCalendar}><CalendarDays size={18} /><strong>{tr('تقويم الأسبوع', 'Weekly Calendar')}</strong><small>{tr('حلقات الأيام القادمة', 'Upcoming sessions')}</small></button>
            <button onClick={onHistory}><History size={18} /><strong>{tr('سجلي', 'My History')}</strong><small>{tr('الحصص والدخول السابق', 'Past sessions & logs')}</small></button>
          </div>
        </aside>

        <div className="t-home-foot">
          <button className="t-secondary t-full" onClick={onRefresh} disabled={loading}>{loading ? tr('جارٍ التحديث…', 'Refreshing…') : tr('تحديث', 'Refresh')}</button>
        </div>
      </div>
    </div>
  )
}
