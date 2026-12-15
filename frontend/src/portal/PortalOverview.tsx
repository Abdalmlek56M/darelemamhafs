import { useEffect, useState } from 'react'
import { ArrowLeft, BookMarked, CalendarDays, CheckCircle2, ClipboardCheck, Clock, MessageSquare, Users, Wallet, XCircle } from 'lucide-react'
import { request } from '../services/apiClient'
import { weekDays } from '../domain/defaults'
import { money } from '../lib/formatters'
import { circleHubApi, type MyJoinRequest } from '../circleHub/circleHubApi'
import StudentHifzPanel from './StudentHifzPanel'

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

const SOON = [
  { Icon: CalendarDays, title: 'مواعيدي', text: 'جدول الحلقات الأسبوعي والحصص الجاية.' },
  { Icon: ClipboardCheck, title: 'حضوري', text: 'حضور وغياب الشهر.' },
  { Icon: Wallet, title: 'الاشتراك والمدفوعات', text: 'المستحق والمدفوع (لولي الأمر).' },
] as const

const STATUS_AR: Record<string, string> = { present: 'حاضر', absent: 'غائب', excused: 'بعذر' }

export default function PortalOverview() {
  const [students, setStudents] = useState<PortalStudent[] | null>(null)
  const [myRequests, setMyRequests] = useState<MyJoinRequest[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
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
      .catch(() => { if (active) setStudents([]) })
    circleHubApi.listMyRequests()
      .then((reqs) => { if (active && Array.isArray(reqs)) setMyRequests(reqs) })
      .catch(() => { /* optional */ })
    return () => { active = false }
  }, [])

  const pendingRequests = myRequests.filter((r) => r.status === 'pending')

  if (!students || students.length === 0) {
    return <section className="portal-card" aria-labelledby="portal-soon-title" data-portal-section="soon">
      <h2 id="portal-soon-title">خدماتي</h2>
      {pendingRequests.length > 0 && (
        <div className="portal-pending-box" style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 12, border: '1px solid var(--line)', background: 'color-mix(in srgb, #c9a64a 10%, transparent)' }}>
          <strong>طلبات انضمام قيد المراجعة ({pendingRequests.length})</strong>
          <ul className="portal-list" style={{ marginTop: 8 }}>
            {pendingRequests.map((req) => (
              <li key={req.id}>
                <strong>{req.circleName}</strong>
                <span><Clock size={14} aria-hidden="true" /> بانتظار قبول الإدارة أو الإشراف{req.teacherName ? ` · أ. ${req.teacherName}` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="portal-tiles">
        {SOON.map(({ Icon, title, text }) => <li key={title} aria-disabled="true"><span aria-hidden="true"><Icon size={22} /></span><div><strong>{title}</strong><small>{text}</small></div><em>قيد التجهيز</em></li>)}
      </ul>
      <p className="portal-muted">الأقسام دي بتتفعّل بمجرد قبول انضمامك لحلقة عبر رابط الدعوة أو ربط حسابك من الإدارة.</p>
    </section>
  }

  const current = students.find((s) => s.id === selectedId) ?? students[0]

  return <section className="portal-card portal-overview" aria-labelledby="portal-overview-title" data-portal-section="overview">
    <div className="portal-overview-head">
      <h2 id="portal-overview-title"><Users size={20} aria-hidden="true" /> {students.length > 1 ? 'متابعة الأبناء' : current.fullName}</h2>
      {students.length > 1 && <div className="portal-child-switch" role="tablist" aria-label="اختيار الابن أو الابنة">
        {students.map((st) => <button key={st.id} type="button" role="tab" aria-selected={st.id === current.id}
          className={st.id === current.id ? 'is-active' : ''} onClick={() => setSelectedId(st.id)}>{st.fullName}</button>)}
      </div>}
    </div>

    {current.circles.length > 0 && (
      <div style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
          {current.circles.map((c) => (
            <div key={c.circleId} style={{ padding: '12px 14px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--bg)', display: 'grid', gap: 8 }}>
              <div>
                <strong style={{ display: 'block', fontSize: 15 }}>{c.circleName}</strong>
                <small className="portal-muted">{c.teacherName ? `أ. ${c.teacherName}` : ''}{c.scheduleText ? ` · ${c.scheduleText}` : ''}</small>
              </div>
              <a className="portal-btn" href={`/circle/${c.circleId}`} style={{ justifyContent: 'center', textDecoration: 'none' }}>
                <MessageSquare size={15} aria-hidden="true" /> مساحة الحلقة (الشات والمحتوى) <ArrowLeft size={14} />
              </a>
            </div>
          ))}
        </div>
      </div>
    )}

    <div className="portal-tabs" role="tablist" aria-label="أقسام البوابة">
      <button type="button" role="tab" aria-selected={tab === 'schedule'} className={tab === 'schedule' ? 'is-active' : ''} onClick={() => setTab('schedule')}>
        <CalendarDays size={16} aria-hidden="true" /> المواعيد ({current.schedule.length})
      </button>
      <button type="button" role="tab" aria-selected={tab === 'attendance'} className={tab === 'attendance' ? 'is-active' : ''} onClick={() => setTab('attendance')}>
        <ClipboardCheck size={16} aria-hidden="true" /> الحضور ({current.attendance.present})
      </button>
      <button type="button" role="tab" aria-selected={tab === 'hifz'} className={tab === 'hifz' ? 'is-active' : ''} onClick={() => setTab('hifz')}>
        <BookMarked size={16} aria-hidden="true" /> الحفظ والشهادات
      </button>
      <button type="button" role="tab" aria-selected={tab === 'finance'} className={tab === 'finance' ? 'is-active' : ''} onClick={() => setTab('finance')}>
        <Wallet size={16} aria-hidden="true" /> المدفوعات
      </button>
    </div>

    {tab === 'schedule' && <div className="portal-panel">
      {current.schedule.length === 0
        ? <p className="portal-muted">لا توجد مواعيد أسبوعية مسجّلة حاليًا.</p>
        : <ul className="portal-list">
          {current.schedule.map((slot, i) => <li key={`${slot.dayOfWeek}-${slot.startsAt}-${i}`}>
            <strong>{slot.circleName}</strong>
            <span><Clock size={14} aria-hidden="true" /> {weekDays[slot.dayOfWeek] ?? ''} · {slot.startsAt} ({slot.durationMinutes} د){slot.teacherName ? ` · أ. ${slot.teacherName}` : ''}</span>
          </li>)}
        </ul>}
    </div>}

    {tab === 'attendance' && <div className="portal-panel">
      <div className="portal-kpis">
        <div className="portal-kpi is-ok"><span>حاضر</span><strong>{current.attendance.present}</strong></div>
        <div className="portal-kpi is-bad"><span>غائب</span><strong>{current.attendance.absent}</strong></div>
        <div className="portal-kpi is-warn"><span>بعذر</span><strong>{current.attendance.excused}</strong></div>
      </div>
      {current.attendance.recent.length === 0
        ? <p className="portal-muted">لا يوجد سجل حضور مسجّل بعد.</p>
        : <ul className="portal-list">
          {current.attendance.recent.map((row, i) => <li key={`${row.date}-${i}`} className="portal-att-row">
            <div><strong>{row.circleName}</strong><small>{row.date}{row.note ? ` · ${row.note}` : ''}</small></div>
            <span className={`portal-pill is-${row.status}`}>
              {row.status === 'present' ? <CheckCircle2 size={14} /> : row.status === 'absent' ? <XCircle size={14} /> : <Clock size={14} />}
              {STATUS_AR[row.status] ?? row.status}
            </span>
          </li>)}
        </ul>}
    </div>}

    {tab === 'hifz' && <div className="portal-panel">
      <StudentHifzPanel studentId={current.id} studentName={current.fullName} circleId={current.circles[0]?.circleId ?? null} />
    </div>}

    {tab === 'finance' && <div className="portal-panel">
      <div className="portal-kpis">
        <div className="portal-kpi"><span>المستحق</span><strong>{money(current.finance.due)}</strong></div>
        <div className="portal-kpi is-ok"><span>المدفوع</span><strong>{money(current.finance.paid)}</strong></div>
        <div className={`portal-kpi ${current.finance.balance > 0 ? 'is-warn' : 'is-ok'}`}><span>المتبقي</span><strong>{money(current.finance.balance)}</strong></div>
      </div>
      {current.finance.payments.length === 0
        ? <p className="portal-muted">لا توجد مدفوعات مسجّلة مؤخرًا.</p>
        : <ul className="portal-list">
          {current.finance.payments.map((p, i) => <li key={i} className="portal-att-row">
            <div><strong>{money(p.amount)}</strong><small>{p.paidAt.slice(0, 10)}{p.method ? ` · ${p.method}` : ''}</small></div>
            {p.reference && <span className="portal-pill">{p.reference}</span>}
          </li>)}
        </ul>}
    </div>}
  </section>
}
