import { useEffect, useState } from 'react'
import { BookOpen, Bot, LogOut } from 'lucide-react'
import { request } from '../services/apiClient'
import { apiGet } from '../services/typedApi'
import { resolvePortalPath } from '../lib/roleRedirect'
import PortalLive from '../portal/PortalLive'
import PortalOverview from '../portal/PortalOverview'
import PortalPassword from '../portal/PortalPassword'
import PortalGoals from '../portal/PortalGoals'
import CompleteProfileGate from '../portal/CompleteProfileGate'
import ThemeToggle from '../components/common/ThemeToggle'
import '../portal/portal.css'

/** Student and guardian portal (route /portal). The filename is kept so route-catalog and parity tooling still match.
 *  A student is not always a child: the wording works for an adult member with no guardian, and for a guardian with children. */
const GUARDIAN_PERMISSION = 'guardian.portal'

export default function MemberPortalComingSoonPage() {
  const [displayName, setDisplayName] = useState('')
  const [userKey, setUserKey] = useState('')
  const [isGuardian, setIsGuardian] = useState(false)
  const [profileCompleted, setProfileCompleted] = useState(true)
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
        setProfileCompleted((me as { profileCompleted?: boolean }).profileCompleted !== false)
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
  if (!profileCompleted) {
    return (
      <CompleteProfileGate
        onCompleted={(nextName) => { setDisplayName(nextName); setProfileCompleted(true) }}
        onLogout={() => void logout()}
      />
    )
  }

  return <div className="portal-page" dir="rtl">
    <header className="portal-top">
      <span className="portal-mark" aria-hidden="true"><BookOpen size={22} /></span>
      <div><small>{isGuardian ? 'بوابة ولي الأمر' : 'بوابة الطالب'}</small><h1>أهلًا {displayName || 'بيك'}</h1></div>
      <ThemeToggle className="portal-icon" />
      <button type="button" className="portal-icon" aria-label="تسجيل الخروج" title="تسجيل الخروج" onClick={() => void logout()}><LogOut size={20} /></button>
    </header>
    <main className="portal-main">
      <PortalLive />
      <PortalOverview />
      {!isGuardian && <PortalGoals userKey={userKey} />}
      <section className="portal-card portal-help" data-portal-section="help">
        <h2><Bot size={20} aria-hidden="true" /> محتاج مساعدة؟</h2>
        <p className="portal-muted">اسأل مساعد الدار عن المواعيد والتواصل، بالكتابة أو بالمايك.</p>
        <button type="button" className="portal-btn" onClick={() => window.dispatchEvent(new Event('dar:assistant-open'))}>اسأل المساعد</button>
      </section>
      <PortalPassword />
    </main>
  </div>
}
