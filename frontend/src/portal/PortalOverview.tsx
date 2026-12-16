import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, BookMarked, CalendarDays, CheckCircle2, ClipboardCheck, Clock, MessageSquare, Users, Wallet, XCircle } from 'lucide-react'
import { request } from '../services/apiClient'
import { weekDays } from '../domain/defaults'
import { formatTime12 } from '../lib/dates'
import { money } from '../lib/formatters'
import { circleHubApi, type MyJoinRequest } from '../circleHub/circleHubApi'
import StudentHifzPanel from './StudentHifzPanel'
import { useLocale } from '../i18n'

type PortalCircle = { circleId: string; circleName: string; teacherName: string | null; scheduleText: string | null }
type PortalSlot = { dayOfWeek: number; startsAt: string; durationMinutes: number; circleName: string; teacherName: string | null }
type PortalAttendanceRow = { date: string; status: string; circleName: string; note: string | null }
type PortalAttendance = { month: string; present: number; absent: number; excused: number; recent: PortalAttendanceRow[] }
type PortalPayment = { amount: number; paidAt: string; method: string | null; reference: string | null }
type PortalFinance = { month: string; due: number; paid: number; balance: number; payments: PortalPayment[] }

export type PortalStudent = {
  id: string
  fullName: string
  status: string
  circles: PortalCircle[]
  schedule: PortalSlot[]
  attendance: PortalAttendance
  finance: PortalFinance
}

type OverviewResponse = { isGuardian?: boolean; month?: string; students?: PortalStudent[] }

const WEEK_DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default function PortalOverview({ guardian = false }: { guardian?: boolean }) {
  const { isEn, tr } = useLocale()
  const [students, setStudents] = useState<PortalStudent[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [myRequests, setMyRequests] = useState<MyJoinRequest[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [inviteCode, setInviteCode] = useState('')
  const [tab, setTab] = useState<'schedule' | 'attendance' | 'hifz' | 'finance'>('schedule')

  useEffect(() => {
    let active = true
    request<OverviewResponse>('/api/v1/portal/overview')
      .then((res) => {
        if (!active) return
        if (Array.isArray(res?.students) && res.students.length > 0) {
          setStudents(res.students)
          setSelectedId(res.students[0].id)
        } else {
          setStudents([])
        }
      })
      .catch(() => { if (active) setFailed(true) })
    circleHubApi.listMyRequests()
      .then((reqs) => { if (active && Array.isArray(reqs)) setMyRequests(reqs) })
      .catch(() => { /* optional */ })
    return () => { active = false }
  }, [attempt])

  const pendingRequests = myRequests.filter((r) => r.status === 'pending')
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft

  const statusLabel = (s: string) => {
    if (s === 'present') return tr('حاضر', 'Present')
    if (s === 'absent') return tr('غائب', 'Absent')
    if (s === 'excused') return tr('بعذر', 'Excused')
    return s
  }

  const soonTiles = [
    { Icon: CalendarDays, title: tr('مواعيدي', 'My Schedule'), text: tr('جدول الحلقات الأسبوعي والحصص القادمة.', 'Weekly circle schedule and upcoming sessions.') },
    { Icon: ClipboardCheck, title: tr('حضوري', 'My Attendance'), text: tr('سجل الحضور والغياب الشهري.', 'Monthly attendance and absence log.') },
    { Icon: Wallet, title: tr('الاشتراك والمدفوعات', 'Subscriptions & Payments'), text: tr('المستحق والمدفوعات المسجّلة.', 'Dues and recorded payment history.') },
  ]

  if (failed) return <section className="portal-card portal-overview">
    <p role="alert">{tr('تعذّر تحميل بيانات الطلاب. تحقق من الاتصال وحاول مرة أخرى.', 'Student records could not be loaded. Check your connection and retry.')}</p>
    <button className="portal-btn" type="button" onClick={() => { setFailed(false); setAttempt((n) => n + 1) }}>{tr('إعادة المحاولة', 'Try again')}</button>
  </section>
  if (!students) return <section className="portal-card portal-overview" role="status">{tr('جارٍ تحميل المواعيد والسجل…', 'Loading schedule and records…')}</section>

  if (students.length === 0) {
    return <section className="portal-card portal-overview" aria-labelledby="portal-soon-title" data-portal-section="soon">
      <h2 id="portal-soon-title">{guardian ? tr('ربط الأبناء بالبوابة', 'Link your children') : tr('انضم إلى حلقتك', 'Join Your Circle')}</h2>
      <p className="portal-muted">{guardian ? tr('تواصل مع إدارة الدار لربط ملف ابنك بحسابك ومتابعة مواعيده وتقدّمه.', 'Contact the academy to link your child’s profile.') : tr('أدخل كود أو رابط الدعوة الذي أرسله لك المعلم أو الإشراف لتفعيل مواعيدك وسجل الحضور والحفظ فور القبول.', 'Paste the invite code or link from your teacher or supervisor to unlock your schedule, attendance, and memorization log upon approval.')}</p>
      {!guardian && <form
        className="portal-invite-inline"
        onSubmit={(e) => {
          e.preventDefault()
          const raw = inviteCode.trim()
          if (!raw) return
          const code = raw.includes('/join/') ? raw.split('/join/').pop()?.split(/[?#]/)[0] ?? raw : raw
          window.location.assign(`/join/${encodeURIComponent(code)}`)
        }}
      >
        <input
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value)}
          placeholder={tr('الصق كود أو رابط دعوة الحلقة هنا…', 'Paste circle invite code or link here…')}
          aria-label={tr('كود أو رابط دعوة الحلقة', 'Circle invite code or link')}
        />
        <button type="submit" className="portal-btn" disabled={!inviteCode.trim()}>
          {tr('انضمام للحلقة', 'Join Circle')}
        </button>
      </form>}
      {pendingRequests.length > 0 && (
        <div className="portal-pending-box">
          <strong>{tr(`طلبات انضمام قيد المراجعة (${pendingRequests.length})`, `Pending Join Requests (${pendingRequests.length})`)}</strong>
          <ul className="portal-list">
            {pendingRequests.map((req) => (
              <li key={req.id}>
                <strong>{req.circleName}</strong>
                <span><Clock size={14} aria-hidden="true" /> {tr('بانتظار قبول الإدارة أو الإشراف', 'Awaiting supervisor or admin approval')}{req.teacherName ? ` · ${tr('أ.', 'T.')} ${req.teacherName}` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="portal-tiles">
        {soonTiles.map(({ Icon, title, text }) => <li key={title} aria-disabled="true"><span aria-hidden="true"><Icon size={22} /></span><div><strong>{title}</strong><small>{text}</small></div><em>{tr('يتفعّل بالانضمام', 'Unlocks on join')}</em></li>)}
      </ul>
    </section>
  }

  const current = students.find((s) => s.id === selectedId) ?? students[0]

  return <section className="portal-card portal-overview" aria-labelledby="portal-overview-title" onKeyDown={(event) => {
    if (!(event.target instanceof HTMLButtonElement) || event.target.getAttribute('role') !== 'tab') return
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) return
    const tabs = Array.from(event.target.parentElement!.querySelectorAll('button'))
    const delta = (event.key === 'ArrowLeft') !== isEn ? 1 : -1
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (tabs.indexOf(event.target) + delta + tabs.length) % tabs.length
    event.preventDefault(); tabs[index].focus(); tabs[index].click()
  }} data-portal-section="overview">
    <div className="portal-overview-head">
      <h2 id="portal-overview-title"><Users size={20} aria-hidden="true" /> {students.length > 1 ? tr('متابعة الأبناء', 'Children Overview') : current.fullName}</h2>
      {!guardian && <a className="member-wird-link" href="#personal-wird"><BookMarked size={16} aria-hidden="true" />{tr('ورد اليوم', 'Daily goals')}</a>}
      {students.length > 1 && <div className="portal-child-switch" role="tablist" aria-label={tr('اختيار الابن أو الابنة', 'Select student')}>
        {students.map((st) => <button key={st.id} type="button" role="tab" aria-selected={st.id === current.id}
          className={st.id === current.id ? 'is-active' : ''} onClick={() => setSelectedId(st.id)}>{st.fullName}</button>)}
      </div>}
    </div>

    {current.circles.length > 0 && (
      <div className="portal-circles-grid">
        {current.circles.map((c) => (
          <div key={c.circleId} className="portal-circle-card">
            <div>
              <span className="member-kicker">{guardian ? current.fullName : tr('حلقتي', 'My circle')}</span>
              <strong>{c.circleName}</strong>
              <small className="portal-muted">{c.teacherName ? `${tr('أ.', 'T.')} ${c.teacherName}` : ''}{c.scheduleText ? ` · ${c.scheduleText}` : ''}</small>
            </div>
            <a className="portal-btn" href={`/circle/${c.circleId}`}>
              <MessageSquare size={15} aria-hidden="true" /> {tr('مساحة الحلقة', 'Circle Hub')} <ArrowIcon size={14} />
            </a>
          </div>
        ))}
      </div>
    )}

    {pendingRequests.length > 0 && <p className="portal-pending-box">{tr('بانتظار قبول الانضمام', 'Pending approval')} · {pendingRequests.map(r => r.circleName).join('، ')}</p>}
    <div className="portal-tabs" role="tablist" aria-label={tr('أقسام البوابة', 'Portal sections')}>
      <button type="button" role="tab" aria-selected={tab === 'schedule'} className={tab === 'schedule' ? 'is-active' : ''} onClick={() => setTab('schedule')}>
        <CalendarDays size={16} aria-hidden="true" /> {tr('المواعيد', 'Schedule')} ({current.schedule.length})
      </button>
      <button type="button" role="tab" aria-selected={tab === 'attendance'} className={tab === 'attendance' ? 'is-active' : ''} onClick={() => setTab('attendance')}>
        <ClipboardCheck size={16} aria-hidden="true" /> {tr('الحضور', 'Attendance')} ({current.attendance.present})
      </button>
      <button type="button" role="tab" aria-selected={tab === 'hifz'} className={tab === 'hifz' ? 'is-active' : ''} onClick={() => setTab('hifz')}>
        <BookMarked size={16} aria-hidden="true" /> {tr('الحفظ والشهادات', 'Hifz & Certificates')}
      </button>
      <button type="button" role="tab" aria-selected={tab === 'finance'} className={tab === 'finance' ? 'is-active' : ''} onClick={() => setTab('finance')}>
        <Wallet size={16} aria-hidden="true" /> {tr('المدفوعات', 'Payments')}
      </button>
    </div>

    {tab === 'schedule' && <div className="portal-panel">
      <h3>{tr('الجدول الأسبوعي · بتوقيت القاهرة', 'Weekly schedule · Cairo time')}</h3>
      {current.schedule.length === 0
        ? <p className="portal-muted">{tr('لا توجد مواعيد أسبوعية مسجّلة حاليًا.', 'No weekly sessions scheduled yet.')}</p>
        : <ul className="portal-list">
          {current.schedule.map((slot, i) => <li key={`${slot.dayOfWeek}-${slot.startsAt}-${i}`}>
            <strong>{slot.circleName}</strong>
            <span><Clock size={14} aria-hidden="true" /> {(isEn ? WEEK_DAYS_EN[slot.dayOfWeek] : weekDays[slot.dayOfWeek]) ?? ''} · <bdi>{isEn ? slot.startsAt.slice(0, 5) : formatTime12(slot.startsAt)}</bdi> ({slot.durationMinutes} {tr('د', 'min')}){slot.teacherName ? ` · ${tr('أ.', 'T.')} ${slot.teacherName}` : ''}</span>
          </li>)}
        </ul>}
    </div>}

    {tab === 'attendance' && <div className="portal-panel">
      <p className="portal-muted">{tr('ملخص الشهر', 'Monthly summary')} · <bdi>{current.attendance.month}</bdi></p>
      <div className="portal-kpis">
        <div className="portal-kpi is-ok"><span>{tr('حاضر', 'Present')}</span><strong>{current.attendance.present}</strong></div>
        <div className="portal-kpi is-bad"><span>{tr('غائب', 'Absent')}</span><strong>{current.attendance.absent}</strong></div>
        <div className="portal-kpi is-warn"><span>{tr('بعذر', 'Excused')}</span><strong>{current.attendance.excused}</strong></div>
      </div>
      <h3>{tr('آخر الحصص المسجّلة', 'Recent sessions')}</h3>
      {current.attendance.recent.length === 0
        ? <p className="portal-muted">{tr('لا يوجد سجل حضور مسجّل بعد.', 'No attendance records yet.')}</p>
        : <ul className="portal-list">
          {current.attendance.recent.map((row, i) => <li key={`${row.date}-${i}`} className="portal-att-row">
            <div><strong>{row.circleName}</strong><small>{row.date}{row.note ? ` · ${row.note}` : ''}</small></div>
            <span className={`portal-pill is-${row.status}`}>
              {row.status === 'present' ? <CheckCircle2 size={14} /> : row.status === 'absent' ? <XCircle size={14} /> : <Clock size={14} />}
              {statusLabel(row.status)}
            </span>
          </li>)}
        </ul>}
    </div>}

    {tab === 'hifz' && <div className="portal-panel">
      <StudentHifzPanel studentId={current.id} studentName={current.fullName} circleId={current.circles[0]?.circleId ?? null} />
    </div>}

    {tab === 'finance' && <div className="portal-panel">
      <p className="portal-muted">{tr('ملخص الشهر', 'Monthly summary')} · <bdi>{current.finance.month}</bdi></p>
      <div className="portal-kpis">
        <div className="portal-kpi"><span>{tr('المستحق', 'Total Due')}</span><strong>{money(current.finance.due)}</strong></div>
        <div className="portal-kpi is-ok"><span>{tr('المدفوع', 'Paid')}</span><strong>{money(current.finance.paid)}</strong></div>
        <div className={`portal-kpi ${current.finance.balance > 0 ? 'is-warn' : 'is-ok'}`}><span>{tr('المتبقي', 'Balance')}</span><strong>{money(current.finance.balance)}</strong></div>
      </div>
      <h3>{tr('آخر الدفعات المسجّلة', 'Recent payments')}</h3>
      {current.finance.payments.length === 0
        ? <p className="portal-muted">{tr('لا توجد مدفوعات مسجّلة مؤخرًا.', 'No recent payments recorded.')}</p>
        : <ul className="portal-list">
          {current.finance.payments.map((p, i) => <li key={i} className="portal-att-row">
            <div><strong>{money(p.amount)}</strong><small>{p.paidAt.slice(0, 10)}{p.method ? ` · ${p.method}` : ''}</small></div>
            {p.reference && <span className="portal-pill">{p.reference}</span>}
          </li>)}
        </ul>}
    </div>}
  </section>
}
