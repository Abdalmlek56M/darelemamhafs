import { useEffect, useState, type Dispatch, type FormEventHandler, type ReactNode, type SetStateAction } from 'react'
import { m as motion } from 'framer-motion'
import { BookOpen, LockKeyhole, RefreshCw, ShieldCheck, UserRound, X } from 'lucide-react'
import type { Branding, LoginCredentials, Notice, SetupCredentials } from '../domain/types'
import SocialLinks from '../components/common/SocialLinks'
import ToastView from '../components/common/ToastView'
import TurnstileWidget, { type TurnstileStatus } from '../security/TurnstileWidget'
import PasswordField from '../components/common/PasswordField'
import { MIN_SETUP_PASSWORD_LENGTH, passwordHint } from '../lib/passwordRules'
import { useLocale } from '../i18n'

type SavedProfile = { username: string; displayName: string; lastUsedAt?: string }

type Props = {
  mode: 'setup' | 'login'
  /** Small line above the logo. The admin gate says it is the admin panel; the shared sign-in page does not. */
  eyebrow?: string
  /** One sentence under the name. The staff gate says it is private; the shared sign-in speaks to students, parents and staff alike. */
  description?: string
  /** Shown at the top of the card (the role picker on the shared sign-in). */
  above?: ReactNode
  /** Replaces the plain forgot-password line (a how-to that can open a chat). */
  forgot?: ReactNode
  /** Optional social sign-in block (e.g. Google) rendered under the submit button. */
  afterLogin?: ReactNode
  /** Optional replacement form (e.g. Sign Up tab) when the user switches away from login. */
  customForm?: ReactNode
  /** A sign-in failure said in words with what to try next; stays on screen until the next try. */
  errorHelp?: { text: string; hint: string } | null
  branding: Branding
  setup: SetupCredentials
  setSetup: Dispatch<SetStateAction<SetupCredentials>>
  login: LoginCredentials
  setLogin: Dispatch<SetStateAction<LoginCredentials>>
  saving: boolean
  onSetup: FormEventHandler<HTMLFormElement>
  onLogin: FormEventHandler<HTMLFormElement>
  onQuickLogin: (credentials: LoginCredentials) => Promise<boolean>
  toast: Notice | null
  clearToast: () => void
}

export default function AuthPage({ mode, eyebrow, above, forgot, afterLogin, customForm, errorHelp, description, branding, setup, setSetup, login, setLogin, saving, onSetup, onLogin, toast, clearToast }: Props) {
  const { tr, t } = useLocale()
  const resolvedEyebrow = eyebrow ?? tr('لوحة الإدارة الداخلية', 'Internal Management Console')
  const resolvedDescription = description ?? tr('هذه لوحة إدارة خاصة وليست الموقع العام للدار. يلزم تسجيل الدخول للوصول إلى السجلات والبيانات.', 'This is a private management console. Sign in to access records and operations.')
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>(() => {
    try { const value = JSON.parse(localStorage.getItem('dar-saved-profiles') || '[]'); return Array.isArray(value) ? value.filter((item): item is SavedProfile => !!item && typeof item.username === 'string' && typeof item.displayName === 'string').slice(0,6) : [] }
    catch { return [] }
  })
  const [turnstile, setTurnstile] = useState<TurnstileStatus>({ enabled: false, ready: false, error: null })
  const [turnstileNotice, setTurnstileNotice] = useState<string | null>(null)
  const [turnstileReset, setTurnstileReset] = useState(0)

  useEffect(() => {
    if (toast?.tone === 'error') setTurnstileReset(value => value + 1)
  }, [toast])
  const useProfile = (profile: SavedProfile) => {
    if (turnstile.enabled && (!turnstile.ready || !login.turnstileToken)) { setTurnstileNotice(tr('أكمل التحقق الأمني أولًا ثم أعد المحاولة.', 'Complete the security check first and try again.')); return }
    setLogin(current => ({ ...current, username: profile.username, password: '', rememberMe: true }))
  }
  const handleLoginSubmit: FormEventHandler<HTMLFormElement> = event => {
    if (turnstile.enabled && (!turnstile.ready || !login.turnstileToken)) {
      event.preventDefault()
      setTurnstileNotice(tr('أكمل التحقق الأمني أولًا ثم أعد المحاولة.', 'Complete the security check first and try again.'))
      return
    }
    setTurnstileNotice(null)
    onLogin(event)
  }

  const removeProfile = (username: string) => { const next = savedProfiles.filter(profile => profile.username.toLowerCase() !== username.toLowerCase()); setSavedProfiles(next); try { localStorage.setItem('dar-saved-profiles', JSON.stringify(next)) } catch { /* ignore local profile storage errors */ } }
  return <div className="auth-screen"><motion.div className="auth-card glass" initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
    <span className="brand-mark">{branding.logoDataUrl?<img src={branding.logoDataUrl} alt={tr('شعار الدار', 'Academy logo')}/>:<BookOpen size={27}/>}</span>{above}<span className="eyebrow">{resolvedEyebrow}</span><h1>{branding.brandName}</h1><p className="auth-description">{resolvedDescription}</p>
    {mode==='login' && !customForm && savedProfiles.length>0 && <div className="saved-profiles-panel"><div className="saved-profiles-heading"><strong>{tr('حسابات محفوظة على هذا الجهاز', 'Saved accounts on this device')}</strong><small>{tr('اضغط لاختيار الحساب ثم أدخل كلمة المرور.', 'Select an account and enter your password.')}</small></div><div className="saved-profiles-grid">{savedProfiles.map(profile=><div className="saved-profile" key={profile.username}><button type="button" className="saved-profile-select" onClick={()=>void useProfile(profile)}><span className="saved-profile-avatar"><UserRound size={16}/></span><span><strong>{profile.displayName}</strong><small>@{profile.username}</small></span></button><button type="button" className="saved-profile-remove" aria-label={tr(`إزالة ${profile.displayName} من الحسابات المحفوظة`, `Remove ${profile.displayName} from saved accounts`)} title={tr('إزالة الحساب المحفوظ', 'Remove saved account')} onClick={()=>removeProfile(profile.username)}><X size={13}/></button></div>)}</div></div>}
    {mode==='setup' ? <form onSubmit={onSetup} className="auth-form"><h2>{tr('إعداد حساب المدير الأول', 'Create Initial Admin Account')}</h2><p>{tr('الحساب الأول يحصل على جميع الصلاحيات، ويمكنك لاحقًا إنشاء حسابات بصلاحيات محددة.', 'The first account receives full permissions. You can create role-scoped accounts afterwards.')}</p>
      <label className="form-field"><span>{tr('اسم المستخدم', 'Username')}</span><input required minLength={3} maxLength={100} autoComplete="username" value={setup.username} onChange={e=>setSetup(s=>({...s,username:e.target.value}))}/></label>
      <label className="form-field"><span>{tr('اسم المدير الظاهر', 'Admin Display Name')}</span><input required maxLength={160} autoComplete="name" value={setup.displayName} onChange={e=>setSetup(s=>({...s,displayName:e.target.value}))}/></label>
      <label className="form-field"><span>{tr(`كلمة المرور (${passwordHint(MIN_SETUP_PASSWORD_LENGTH)})`, `Password (at least ${MIN_SETUP_PASSWORD_LENGTH} characters)`)}</span><input type="password" required minLength={MIN_SETUP_PASSWORD_LENGTH} maxLength={200} autoComplete="new-password" value={setup.password} onChange={e=>setSetup(s=>({...s,password:e.target.value}))}/></label>
      <label className="form-field"><span>{tr('تأكيد كلمة المرور', 'Confirm Password')}</span><input type="password" required minLength={6} maxLength={200} autoComplete="new-password" value={setup.confirmPassword} onChange={e=>setSetup(s=>({...s,confirmPassword:e.target.value}))}/></label>
      <button className="primary-button full-width" type="submit" disabled={saving}>{saving?<RefreshCw className="spin" size={16}/>:<ShieldCheck size={16}/>} {tr('إنشاء حساب المدير', 'Create Admin Account')}</button>
    </form> : customForm ? customForm : <form onSubmit={handleLoginSubmit} className="auth-form"><h2>{t('login.title')}</h2>
      <label className="form-field"><span>{tr('اسم المستخدم أو البريد الإلكتروني', 'Username or Email')}</span><input required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={login.username} onChange={e=>setLogin(s=>({...s,username:e.target.value}))}/></label>
      <PasswordField label={tr('كلمة المرور', 'Password')} required autoComplete="current-password" value={login.password} onChange={e=>setLogin(s=>({...s,password:e.target.value}))}/>
      <label className="remember-me-option"><input type="checkbox" checked={login.rememberMe} onChange={e=>setLogin(s=>({...s,rememberMe:e.target.checked}))}/><span><strong>{tr('تذكّرني على هذا الجهاز', 'Remember me on this device')}</strong><small>{tr('يحافظ على تسجيل الدخول لمدة تصل إلى 30 يومًا. لا تفعّله على جهاز مشترك.', 'Keeps you signed in for up to 30 days. Avoid enabling on shared devices.')}</small></span></label>
      <TurnstileWidget configUrl="/api/auth/config" resetSignal={turnstileReset} onToken={token=>setLogin(s=>({...s,turnstileToken: token ?? undefined}))} onStatus={status=>{ setTurnstile(status); if (!status.enabled) setTurnstileNotice(null) }} />
      {errorHelp && <div className="login-error" role="alert"><strong>{errorHelp.text}</strong><span>{errorHelp.hint}</span></div>}
      {(turnstileNotice || turnstile.error) && <p className="turnstile-notice" role="alert">{turnstileNotice ?? turnstile.error}</p>}
      <button className="primary-button full-width" type="submit" disabled={saving}>{saving?<RefreshCw className="spin" size={16}/>:<LockKeyhole size={16}/>} {t('login.title')}</button>
      {afterLogin}
      {forgot ?? <p className="auth-password-help">{tr('نسيت كلمة المرور؟ اطلب من إدارة الدار تعيين كلمة جديدة لك. لأمانك، لا نحفظ كلمات المرور على الجهاز.', 'Forgot your password? Ask the administration to set a new one. Passwords are never saved on this device.')}</p>}
    </form>}
    <div className="auth-security"><LockKeyhole size={15}/><span>{t('login.secure')}</span></div>
  </motion.div><SocialLinks branding={branding} className="auth-social-links"/><div className="copyright-line">{t('home.footer.rights', { brand: branding.brandName })}</div><ToastView toast={toast} clear={clearToast}/></div>
}
