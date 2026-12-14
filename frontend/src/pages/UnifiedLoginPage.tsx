import { useEffect, useState, type FormEvent } from 'react'
import { RefreshCw, UserPlus } from 'lucide-react'
import AuthPage from './AuthPage'
import ConnectionCheckingView from './ConnectionCheckingView'
import MotionRoot from '../components/common/MotionRoot'
import PasswordField from '../components/common/PasswordField'
import TurnstileWidget from '../security/TurnstileWidget'
import { defaultBranding } from '../domain/defaults'
import type { Branding, LoginCredentials, Notice, Session, SetupCredentials } from '../domain/types'
import { request } from '../services/apiClient'
import { ApiError } from '../lib/userMessages'
import { resolvePortalPath, resolvePostLoginPath } from '../lib/roleRedirect'
import { t, type MessageKey } from '../i18n'
import RoleSwitch, { readRole, type LoginRole } from '../login/RoleSwitch'
import BrandPanel from '../login/BrandPanel'
import GoogleSignInButton from '../login/GoogleSignInButton'
import ThemeToggle from '../components/common/ThemeToggle'
import '../login/login.css'
import { MIN_SETUP_PASSWORD_LENGTH, passwordTooShort } from '../lib/passwordRules'

type V1Session = {
  id: string
  username: string
  displayName: string
  permissions?: string[]
  permissionCodes?: string[]
  teacherId?: string | null
}

type PublicAuthConfig = {
  enabled: boolean
  siteKey: string | null
  googleClientId?: string | null
  registrationEnabled?: boolean
}

function readPermissions(session: V1Session): string[] {
  return session.permissions ?? session.permissionCodes ?? []
}

export function loginEyebrow(search: string): string {
  const role = readRole(search)
  return t(`login.eyebrow.${role || 'default'}` as MessageKey)
}

export function loginDescription(search: string): string {
  const role = readRole(search)
  return t(`login.desc.${role || 'default'}` as MessageKey)
}

export function loginErrorHelp(error: unknown): { text: string; hint: string } {
  if (error instanceof ApiError) {
    if (error.status === 401) return { text: t('login.error.badCredentials'), hint: t('login.error.badCredentialsHint') }
    if (error.status === 429) return { text: t('login.error.tooMany'), hint: t('login.error.genericHint') }
    if (error.status === 0) return { text: t('login.error.network'), hint: t('login.error.networkHint') }
  }
  return { text: error instanceof Error && error.message ? error.message : t('login.error.generic'), hint: t('login.error.genericHint') }
}

export default function UnifiedLoginPage() {
  const [gate, setGate] = useState<'checking' | 'setup' | 'login'>('checking')
  const [tab, setTab] = useState<'login' | 'register'>(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login'))
  const [branding, setBranding] = useState<Branding>(defaultBranding)
  const [authConfig, setAuthConfig] = useState<PublicAuthConfig>({ enabled: false, siteKey: null, googleClientId: null, registrationEnabled: true })
  const [setup, setSetup] = useState<SetupCredentials>({ username: 'admin', displayName: 'مدير الدار', password: '', confirmPassword: '' })
  const [login, setLogin] = useState<LoginCredentials>({ username: '', password: '', rememberMe: false })
  const [reg, setReg] = useState<{ displayName: string; email: string; password: string; confirmPassword: string; accountType: 'student' | 'guardian'; turnstileToken?: string }>({
    displayName: '', email: '', password: '', confirmPassword: '', accountType: 'student',
  })
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<Notice | null>(null)
  const [errorHelp, setErrorHelp] = useState<{ text: string; hint: string } | null>(null)
  const [search, setSearch] = useState(() => (typeof window === 'undefined' ? '' : window.location.search))

  const nextTarget = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('next')
    : null

  useEffect(() => {
    let mounted = true
    const boot = async () => {
      try {
        try {
          const publicBrand = await request<Branding>('/api/branding')
          if (mounted) setBranding({ ...defaultBranding, ...publicBrand })
        } catch { /* fallback branding */ }
        try {
          const cfg = await request<PublicAuthConfig>('/api/v1/auth/config')
          if (mounted && cfg) setAuthConfig(cfg)
        } catch { /* fallback config */ }
        const status = await request<{ needsInitialAdmin: boolean }>('/api/setup/status')
        if (!mounted) return
        if (status.needsInitialAdmin) {
          setGate('setup')
          return
        }
        try {
          const me = await request<V1Session>('/api/v1/auth/me')
          if (mounted) window.location.replace(resolvePostLoginPath(readPermissions(me), nextTarget, readRole(window.location.search)))
        } catch {
          if (mounted) setGate('login')
        }
      } catch {
        if (mounted) setGate('login')
      }
    }
    void boot()
    return () => { mounted = false }
  }, [nextTarget])

  // Single atomic sign-in: Dar.Api now issues both dar_session and the management cookie in one call (fixes Turnstile double-burn).
  const signInAndRedirect = async (credentials: LoginCredentials) => {
    setSaving(true)
    setErrorHelp(null)
    try {
      const signedIn = await request<V1Session>('/api/v1/auth/password', {
        method: 'POST',
        body: JSON.stringify(credentials),
      })
      const perms = readPermissions(signedIn)
      window.location.replace(resolvePostLoginPath(perms, nextTarget, readRole(search)))
      return true
    } catch (error) {
      setErrorHelp(loginErrorHelp(error))
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleGoogleCredential = async (idToken: string) => {
    setSaving(true)
    setErrorHelp(null)
    try {
      const signedIn = await request<V1Session>('/api/v1/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken, accountType: tab === 'register' ? reg.accountType : (readRole(search) === 'guardian' ? 'guardian' : 'student') }),
      })
      const perms = readPermissions(signedIn)
      window.location.replace(resolvePostLoginPath(perms, nextTarget, readRole(search)))
    } catch (error) {
      setErrorHelp(loginErrorHelp(error))
    } finally {
      setSaving(false)
    }
  }

  const onLogin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void signInAndRedirect(login)
  }

  const onRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorHelp(null)
    if (reg.password.length < 8) {
      setErrorHelp({ text: 'كلمة المرور قصيرة جدًا.', hint: 'يجب أن تكون كلمة المرور 8 أحرف على الأقل.' })
      return
    }
    if (reg.password !== reg.confirmPassword) {
      setErrorHelp({ text: 'تأكيد كلمة المرور غير مطابق.', hint: 'أعد كتابة نفس كلمة المرور في الحقلين.' })
      return
    }
    setSaving(true)
    try {
      const created = await request<V1Session>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: reg.displayName.trim(),
          email: reg.email.trim(),
          password: reg.password,
          accountType: reg.accountType,
          turnstileToken: reg.turnstileToken,
        }),
      })
      window.location.replace(resolvePostLoginPath(readPermissions(created), nextTarget, reg.accountType))
    } catch (error) {
      setErrorHelp(loginErrorHelp(error))
    } finally {
      setSaving(false)
    }
  }

  const onSetup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (setup.password.length < MIN_SETUP_PASSWORD_LENGTH) {
      setToast({ tone: 'error', text: passwordTooShort(MIN_SETUP_PASSWORD_LENGTH) })
      return
    }
    if (setup.password !== setup.confirmPassword) {
      setToast({ tone: 'error', text: 'تأكيد كلمة المرور غير مطابق.' })
      return
    }
    setSaving(true)
    try {
      const created = await request<Session>('/api/setup/admin', {
        method: 'POST',
        body: JSON.stringify({ username: setup.username, displayName: setup.displayName, password: setup.password }),
      })
      window.location.replace(resolvePortalPath(created.permissionCodes))
    } catch (error) {
      setToast({ tone: 'error', text: error instanceof Error ? error.message : 'تعذر إعداد الحساب الأول.' })
    } finally {
      setSaving(false)
    }
  }

  const pickRole = (role: LoginRole) => {
    try {
      const url = new URL(window.location.href)
      url.searchParams.set('portal', role)
      window.history.replaceState({}, '', url)
    } catch { /* best-effort */ }
    setSearch('?' + new URLSearchParams({ portal: role }).toString())
    setErrorHelp(null)
  }

  const whatsapp = branding.whatsappUrl
  const forgot = <details className="login-forgot">
    <summary>{t('login.forgot.summary')}</summary>
    <p>{t('login.forgot.body')}</p>
    {whatsapp ? <a className="login-forgot-link" href={whatsapp} target="_blank" rel="noopener noreferrer">{t('login.forgot.whatsapp')}</a> : <p>{t('login.forgot.noChannel')}</p>}
  </details>

  const googleBtn = authConfig.googleClientId ? (
    <GoogleSignInButton
      clientId={authConfig.googleClientId}
      disabled={saving}
      text={tab === 'register' ? 'signup_with' : 'continue_with'}
      onCredential={(token) => void handleGoogleCredential(token)}
    />
  ) : null

  const authModeTabs = gate === 'login' ? (
    <div className="auth-mode-tabs" role="tablist" aria-label="تسجيل الدخول أو إنشاء حساب">
      <button type="button" role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'is-on' : ''} onClick={() => { setTab('login'); setErrorHelp(null) }}>
        تسجيل الدخول
      </button>
      {authConfig.registrationEnabled !== false && (
        <button type="button" role="tab" aria-selected={tab === 'register'} className={tab === 'register' ? 'is-on' : ''} onClick={() => { setTab('register'); setErrorHelp(null) }}>
          إنشاء حساب جديد
        </button>
      )}
    </div>
  ) : null

  const registerForm = tab === 'register' ? (
    <form onSubmit={onRegister} className="auth-form">
      <h2>إنشاء حساب جديد</h2>
      <div className="reg-type-switch" role="radiogroup" aria-label="نوع الحساب">
        <button type="button" role="radio" aria-checked={reg.accountType === 'student'} className={reg.accountType === 'student' ? 'is-on' : ''} onClick={() => setReg(s => ({ ...s, accountType: 'student' }))}>
          طالب / طالبة
        </button>
        <button type="button" role="radio" aria-checked={reg.accountType === 'guardian'} className={reg.accountType === 'guardian' ? 'is-on' : ''} onClick={() => setReg(s => ({ ...s, accountType: 'guardian' }))}>
          ولي أمر
        </button>
      </div>
      <label className="form-field">
        <span>الاسم الكامل</span>
        <input required minLength={2} maxLength={160} autoComplete="name" placeholder="مثال: مريم أحمد محمد" value={reg.displayName} onChange={e => setReg(s => ({ ...s, displayName: e.target.value }))} />
      </label>
      <label className="form-field">
        <span>البريد الإلكتروني</span>
        <input required type="email" dir="ltr" maxLength={200} autoComplete="email" placeholder="name@example.com" value={reg.email} onChange={e => setReg(s => ({ ...s, email: e.target.value }))} />
      </label>
      <PasswordField label="كلمة المرور (8 أحرف على الأقل)" required minLength={8} autoComplete="new-password" value={reg.password} onChange={e => setReg(s => ({ ...s, password: e.target.value }))} />
      <PasswordField label="تأكيد كلمة المرور" required minLength={8} autoComplete="new-password" value={reg.confirmPassword} onChange={e => setReg(s => ({ ...s, confirmPassword: e.target.value }))} />
      <TurnstileWidget configUrl="/api/auth/config" onToken={token => setReg(s => ({ ...s, turnstileToken: token ?? undefined }))} onStatus={() => {}} />
      {errorHelp && <div className="login-error" role="alert"><strong>{errorHelp.text}</strong><span>{errorHelp.hint}</span></div>}
      <button className="primary-button full-width" type="submit" disabled={saving}>
        {saving ? <RefreshCw className="spin" size={16} /> : <UserPlus size={16} />} إنشاء الحساب والدخول
      </button>
      {googleBtn}
      <p className="auth-password-help">سيتم إنشاء حسابك فورًا، وتقوم إدارة الدار بربطه ببيانات الطالب أو تعيين دورك (معلمة/مشرفة).</p>
    </form>
  ) : undefined

  if (gate === 'checking') return <ConnectionCheckingView branding={branding} />

  return (
    <MotionRoot>
      <div className="login-split">
        <div className="login-theme-slot"><ThemeToggle /></div>
        <BrandPanel brandName={branding.brandName} logoDataUrl={branding.logoDataUrl} />
        <div className="login-main">
          <AuthPage
            above={gate === 'login' ? <>{authModeTabs}{tab === 'login' && <RoleSwitch value={readRole(search)} onChange={pickRole} />}</> : undefined}
            forgot={forgot}
            afterLogin={googleBtn}
            customForm={registerForm}
            errorHelp={errorHelp}
            description={tab === 'register' ? 'أنشئ حسابك الجديد أو سجّل مباشرة بحساب Google للوصول السريع لبوابة الدار.' : loginDescription(search)}
            eyebrow={tab === 'register' ? 'انضم إلى دار الإمام حفص' : loginEyebrow(search)}
            mode={gate}
            branding={branding}
            setup={setup}
            setSetup={setSetup}
            login={login}
            setLogin={setLogin}
            saving={saving}
            onSetup={onSetup}
            onLogin={onLogin}
            onQuickLogin={signInAndRedirect}
            toast={toast}
            clearToast={() => setToast(null)}
          />
          {tab === 'login' && authConfig.registrationEnabled !== false && (
            <p className="login-noaccount">
              {t('login.noAccount')}{' '}
              <button type="button" className="text-link" onClick={() => { setTab('register'); setErrorHelp(null) }}>أنشئ حسابًا جديدًا الآن</button>
            </p>
          )}
        </div>
      </div>
    </MotionRoot>
  )
}
