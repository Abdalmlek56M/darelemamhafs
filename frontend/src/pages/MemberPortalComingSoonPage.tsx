import { useEffect, useState } from 'react'
import { BookOpen, Bot, KeyRound, LogOut, X } from 'lucide-react'
import { request } from '../services/apiClient'
import { apiGet } from '../services/typedApi'
import { resolvePortalPath } from '../lib/roleRedirect'
import PortalLive from '../portal/PortalLive'
import PortalOverview from '../portal/PortalOverview'
import PortalPassword from '../portal/PortalPassword'
import PortalGoals from '../portal/PortalGoals'
import CompleteProfileGate from '../portal/CompleteProfileGate'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
import '../portal/portal.css'

/** Student and guardian portal (route /portal). The filename is kept so route-catalog and parity tooling still match.
 *  A student is not always a child: the wording works for an adult member with no guardian, and for a guardian with children. */
const GUARDIAN_PERMISSION = 'guardian.portal'

export default function MemberPortalComingSoonPage() {
  const { dir, t, tr } = useLocale()
  const [displayName, setDisplayName] = useState('')
  const [userKey, setUserKey] = useState('')
  const [isGuardian, setIsGuardian] = useState(false)
  const [profileCompleted, setProfileCompleted] = useState(true)
  const [checking, setChecking] = useState(true)
  const [pwOpen, setPwOpen] = useState(false)

  useEffect(() => {
    document.title = tr('بوابة الطالب وولي الأمر — دار الإمام حفص', 'Student & Guardian Portal — Dar Al-Imam Hafs')
  }, [tr])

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

  if (checking) return <div className="portal-page portal-center" dir={dir}><p role="status">{tr('جارٍ التحقق من الجلسة…', 'Verifying session…')}</p></div>
  if (!profileCompleted) {
    return (
      <CompleteProfileGate
        onCompleted={(nextName) => { setDisplayName(nextName); setProfileCompleted(true) }}
        onLogout={() => void logout()}
      />
    )
  }

  return <div className="portal-page" dir={dir}>
    <header className="portal-top">
      <span className="portal-mark" aria-hidden="true"><BookOpen size={22} /></span>
      <div>
        <small>{isGuardian ? tr('بوابة ولي الأمر', 'Guardian Portal') : tr('بوابة الطالب', 'Student Portal')}</small>
        <h1>{tr(`أهلًا ${displayName || 'بيك'}`, `Welcome, ${displayName || 'there'}`)}</h1>
      </div>
      <button
        type="button"
        className="portal-icon"
        aria-label={tr('اسأل المساعد', 'Ask Assistant')}
        title={tr('اسأل مساعد الدار', 'Ask Academy Assistant')}
        onClick={() => window.dispatchEvent(new Event('dar:assistant-open'))}
      >
        <Bot size={20} />
      </button>
      <button
        type="button"
        className="portal-icon"
        aria-label={tr('تغيير كلمة المرور', 'Change Password')}
        title={tr('تغيير كلمة المرور', 'Change Password')}
        onClick={() => setPwOpen(true)}
      >
        <KeyRound size={19} />
      </button>
      <LanguageToggle />
      <ThemeToggle className="portal-icon" />
      <button type="button" className="portal-icon" aria-label={t('common.logout')} title={t('common.logout')} onClick={() => void logout()}><LogOut size={20} /></button>
    </header>
    <main className="portal-main">
      <PortalLive />
      <PortalOverview />
      {!isGuardian && <PortalGoals userKey={userKey} />}
    </main>
    {pwOpen && (
      <div className="portal-modal-backdrop" role="dialog" aria-modal="true" aria-label={tr('تغيير كلمة المرور', 'Change Password')} onClick={() => setPwOpen(false)}>
        <div className="portal-modal-card" onClick={(e) => e.stopPropagation()}>
          <div className="portal-modal-head">
            <h2><KeyRound size={19} aria-hidden="true" /> {tr('تغيير كلمة المرور', 'Change Password')}</h2>
            <button type="button" className="portal-icon-sm" aria-label={tr('إغلاق', 'Close')} onClick={() => setPwOpen(false)}><X size={18} /></button>
          </div>
          <PortalPassword initialOpen embedded onClose={() => setPwOpen(false)} />
        </div>
      </div>
    )}
  </div>
}
