import { money } from '../../lib/formatters'
import { AlertTriangle, ArrowLeft, BookOpen, CalendarClock, CheckCircle2, Film, Radio, UserPlus, Wallet } from 'lucide-react'
import { dashboardToday, todaySummary, type TodayInput, type TodayItem } from '../../domain/dashboardToday'
import type { Page } from '../../domain/types'

type Props = TodayInput & {
  name: string
  status?: 'checking' | 'ready' | 'unavailable'
  onRetry?: () => void
  onOpen: (page: Page) => void
  onAddStudent?: () => void
}

const ICON: Record<TodayItem['id'], typeof Wallet> = { requests: AlertTriangle, notifications: AlertTriangle, live: Radio, balance: Wallet }

/** Top of the admin dashboard: who is greeted, what needs a decision now, and the four jobs done most often. */
export default function TodayPanel({ name, status = 'ready', onRetry, onOpen, onAddStudent, ...input }: Props) {
  const items = dashboardToday(input).filter(item => item.tone !== 'ok' || status === 'ready')
  const { has } = input
  const quick: { key: string; label: string; icon: typeof Wallet; run: () => void }[] = [
    ...(onAddStudent && has('students.create') ? [{ key: 'student', label: 'إضافة طالب', icon: UserPlus, run: onAddStudent }] : []),
    ...(has('schedule.read') ? [{ key: 'schedule', label: 'المواعيد والحضور', icon: CalendarClock, run: () => onOpen('schedule') }] : []),
    ...(has('finance.read') ? [{ key: 'payments', label: 'التحصيل', icon: Wallet, run: () => onOpen('payments') }] : []),
    ...(has('circles.read') ? [{ key: 'circles', label: 'الحلقات', icon: BookOpen, run: () => onOpen('circles') }] : []),
    ...(has('meet.media.view') ? [{ key: 'meet', label: 'التسجيلات والمحاضرات', icon: Film, run: () => onOpen('meet') }] : []),
  ]
  return <section className="dar-today" aria-labelledby="dar-today-title" data-testid="dashboard-today">
    <div className="dar-today-head">
      <div>
        <span className="eyebrow">متابعة اليوم</span>
        <h2 id="dar-today-title">السلام عليكم{name ? `، ${name}` : ''}</h2>
        <p role="status">{status === 'checking' ? 'جارٍ تحديث ملخص اليوم…' : status === 'unavailable' ? 'تعذّر إكمال التحديث. قد تكون بعض البيانات غير محدّثة.' : todaySummary(items)}</p>
        {status === 'unavailable' && onRetry && <button type="button" className="dar-attention-go" onClick={onRetry}>إعادة المحاولة</button>}
      </div>
    </div>
    {items.length > 0 && <ul className="dar-attention" aria-label="ما يحتاج انتباهك">
      {items.map((item) => {
        const Icon = item.tone === 'ok' ? CheckCircle2 : ICON[item.id]
        return <li key={item.id} className={`dar-attention-item is-${item.tone}`}>
          <span className="dar-attention-icon" aria-hidden="true"><Icon size={18} /></span>
          <strong>{item.title}{item.id === 'balance' && <bdi className="dar-due">{money(input.balance)}</bdi>}</strong>
          <button type="button" className="dar-attention-go" onClick={() => onOpen(item.page)}>{item.action}<ArrowLeft size={15} aria-hidden="true" /></button>
        </li>
      })}
    </ul>}
    {quick.length > 0 && <div className="dar-quick" role="group" aria-label="إجراءات سريعة">
      {quick.map(({ key, label, icon: Icon, run }) => <button key={key} type="button" className="dar-quick-btn" onClick={run}><Icon size={18} aria-hidden="true" />{label}</button>)}
    </div>}
  </section>
}
