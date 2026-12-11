import { useEffect, useState } from 'react'
import { BookOpen, Bot, CalendarDays, ClipboardCheck, LogOut, Wallet } from 'lucide-react'
import { request } from '../services/apiClient'
import { apiGet } from '../services/typedApi'
import { resolvePortalPath } from '../lib/roleRedirect'
import PortalLive from '../portal/PortalLive'
import PortalPassword from '../portal/PortalPassword'
import PortalGoals from '../portal/PortalGoals'
import '../portal/portal.css'

/** Student and guardian portal (route /portal). The filename is kept so route-catalog and parity tooling still match.
 *  A student is not always a child: the wording works for an adult member with no guardian, and for a guardian with children.
 *  Schedule, attendance and payments need the /api/v1/portal/* host (docs/design/student-guardian-accounts.md): shown as "being prepared", never faked. */
const GUARDIAN_PERMISSION = 'guardian.portal'
const SOON = [
  { Icon: CalendarDays, title: 'مواعيدي', text: 'جدول الحلقات الأسبوعي والحصص الجاية.' },
  { Icon: ClipboardCheck, title: 'حضوري', text: 'حضور وغياب الشهر.' },
  { Icon: Wallet, title: 'الاشتراك والمدفوعات', text: 'المستحق والمدفوع (لولي الأمر).' },
] as const

export default function MemberPortalComingSoonPage() {
  const [displayName, setDisplayName] = useState('')
  const [userKey, setUserKey] = useState('')
  const [isGuardian, setIsGuardian] = useState(false)
  const [checking, setChecking] = useState(true)

  useEffect(() => { document.title = 'بوابة الطالب وولي الأمر — دار الإمام حفص' }, [])

  useEffect(() => {
    let mounted = true
    apiGet('/api/v1/auth/me')
      .then((me) => {
        if (!mounted) return
        const target = resolvePortalPath(me.permissionCodes)
        if (target !== '/portal') { window.location.replace(target); return }
        setDisplayName(me.displayName)
        setUserKey(String((me as { id?: string }).id ?? me.displayName))
        setIsGuardian(me.permissionCodes.includes(GUARDIAN_PERMISSION))
        setChecking(false)
      })
      .catch(() => { if (mounted) window.location.replace('/login') })
    return () => { mounted = false }
  }, [])

  const logout = async () => {
    await Promise.allSettled([request('/api/v1/auth/logout', { method: 'POST' }), request('/api/auth/logout', { method: 'POST' })])
    window.location.replace('/login')
  }

  if (checking) return <div className="portal-page portal-center"><p role="status">جارٍ التحقق من الجلسة…</p></div>

  return <div className="portal-page" dir="rtl">
    <header className="portal-top">
      <span className="portal-mark" aria-hidden="true"><BookOpen size={22} /></span>
      <div><small>{isGuardian ? 'بوابة ولي الأمر' : 'بوابة الطالب'}</small><h1>أهلًا {displayName || 'بيك'}</h1></div>
      <button type="button" className="portal-icon" aria-label="تسجيل الخروج" title="تسجيل الخروج" onClick={() => void logout()}><LogOut size={20} /></button>
    </header>
    <main className="portal-main">
      <PortalLive />
      {!isGuardian && <PortalGoals userKey={userKey} />}
      <section className="portal-card" aria-labelledby="portal-soon-title" data-portal-section="soon">
        <h2 id="portal-soon-title">خدماتي</h2>
        <ul className="portal-tiles">
          {SOON.map(({ Icon, title, text }) => <li key={title} aria-disabled="true"><span aria-hidden="true"><Icon size={22} /></span><div><strong>{title}</strong><small>{text}</small></div><em>قيد التجهيز</em></li>)}
        </ul>
        <p className="portal-muted">الأقسام دي بتتفعّل قريبًا. لحد وقتها، الإدارة بترد على أي استفسار.</p>
      </section>
      <section className="portal-card portal-help" data-portal-section="help">
        <h2><Bot size={20} aria-hidden="true" /> محتاج مساعدة؟</h2>
        <p className="portal-muted">اسأل مساعد الدار عن المواعيد والتواصل، بالكتابة أو بالمايك.</p>
        <button type="button" className="portal-btn" onClick={() => window.dispatchEvent(new Event('dar:assistant-open'))}>اسأل المساعد</button>
      </section>
      <PortalPassword />
    </main>
  </div>
}
