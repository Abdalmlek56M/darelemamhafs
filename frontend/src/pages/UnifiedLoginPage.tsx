import { useEffect, useState, type FormEvent } from 'react'
import AuthPage from './AuthPage'
import ConnectionCheckingView from './ConnectionCheckingView'
import MotionRoot from '../components/common/MotionRoot'
import { defaultBranding } from '../domain/defaults'
import type { Branding, LoginCredentials, Notice, Session, SetupCredentials } from '../domain/types'
import { request } from '../services/apiClient'
import { ApiError, loginErrorMessage } from '../lib/userMessages'
import { resolvePortalPath, resolvePostLoginPath } from '../lib/roleRedirect'
import { MIN_SETUP_PASSWORD_LENGTH, passwordTooShort } from '../lib/passwordRules'

type V1Session = {
  id: string
  username: string
  displayName: string
  permissions?: string[]
  permissionCodes?: string[]
  teacherId?: string | null
}

function readPermissions(session: V1Session): string[] {
  return session.permissions ?? session.permissionCodes ?? []
}

const PORTAL_LABEL: Record<string, string> = { student: 'دخول بوابة الطالب', guardian: 'دخول بوابة ولي الأمر', teacher: 'دخول بوابة المعلمة', supervisor: 'دخول بوابة المشرفة' }
/** The home page links here with ?portal=…: only a label, the server still decides where each account lands. */
export function loginEyebrow(search: string): string {
  return PORTAL_LABEL[new URLSearchParams(search).get('portal') ?? ''] ?? 'تسجيل الدخول'
}

/** What the person is told under the school name: matches the door they came through, never "admin only". */
export function loginDescription(search: string): string {
  const portal = new URLSearchParams(search).get('portal') ?? ''
  if (portal === 'student') return 'ادخل بحساب الطالب الذي أعطتك إياه الإدارة لتتابع حلقاتك وتدخل الحلقة المباشرة.'
  if (portal === 'guardian') return 'ادخل بحساب ولي الأمر الذي أعطتك إياه الإدارة لتتابع أبناءك.'
  if (portal === 'teacher' || portal === 'supervisor') return 'ادخلي بحساب الدار لتصلي إلى حلقاتك ومهامك اليومية.'
  return 'سجّل دخولك بحسابك في الدار، وهتفتح لك بوابتك تلقائيًا: طالب، ولي أمر، معلمة، مشرفة أو إدارة.'
}

export default function UnifiedLoginPage() {
  const [gate, setGate] = useState<'checking' | 'setup' | 'login'>('checking')
  const [branding, setBranding] = useState<Branding>(defaultBranding)
  const [setup, setSetup] = useState<SetupCredentials>({ username: 'admin', displayName: 'مدير الدار', password: '', confirmPassword: '' })
  const [login, setLogin] = useState<LoginCredentials>({ username: '', password: '', rememberMe: false })
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<Notice | null>(null)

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
        const status = await request<{ needsInitialAdmin: boolean }>('/api/setup/status')
        if (!mounted) return
        if (status.needsInitialAdmin) {
          setGate('setup')
          return
        }
        try {
          const me = await request<V1Session>('/api/v1/auth/me')
          if (mounted) window.location.replace(resolvePostLoginPath(readPermissions(me), nextTarget))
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

  const signInAndRedirect = async (credentials: LoginCredentials) => {
    setSaving(true)
    try {
      const signedIn = await request<V1Session>('/api/v1/auth/password', {
        method: 'POST',
        body: JSON.stringify(credentials),
      })
      const perms = readPermissions(signedIn)
      if (resolvePortalPath(perms) === '/management') {
        await request<Session>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username: credentials.username, password: credentials.password, rememberMe: credentials.rememberMe }),
        })
      }
      window.location.replace(resolvePostLoginPath(perms, nextTarget))
      return true
    } catch (error) {
      const message = error instanceof ApiError && error.status === 401
        ? loginErrorMessage(401, error.message, error.serverMessage)
        : error instanceof Error ? error.message : 'تعذر تسجيل الدخول. راجع البيانات.'
      setToast({ tone: 'error', text: message })
      return false
    } finally {
      setSaving(false)
    }
  }

  const onLogin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void signInAndRedirect(login)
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

  if (gate === 'checking') return <ConnectionCheckingView branding={branding} />

  return (
    <MotionRoot>
      <AuthPage
        description={loginDescription(typeof window === 'undefined' ? '' : window.location.search)}
        eyebrow={loginEyebrow(typeof window === 'undefined' ? '' : window.location.search)}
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
    </MotionRoot>
  )
}
