import { useState, type FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { request } from '../services/apiClient'
import { MIN_PASSWORD_LENGTH, passwordHint, passwordTooShort } from '../lib/passwordRules'
import { useLocale } from '../i18n'

type Props = {
  initialOpen?: boolean
  embedded?: boolean
  onClose?: () => void
}

/** Change own password. The three fields have visible labels; the result is said in words, not only color. */
export default function PortalPassword({ initialOpen = false, embedded = false, onClose }: Props) {
  const { tr } = useLocale()
  const [open, setOpen] = useState(initialOpen)
  const [form, setForm] = useState({ current: '', next: '', again: '' })
  const [state, setState] = useState<{ kind: 'idle' | 'saving' | 'ok' | 'error'; text: string }>({ kind: 'idle', text: '' })
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (form.next.length < MIN_PASSWORD_LENGTH) {
      setState({ kind: 'error', text: tr(passwordTooShort(), `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`) })
      return
    }
    if (form.next !== form.again) {
      setState({ kind: 'error', text: tr('تأكيد كلمة المرور مش مطابق.', 'Password confirmation does not match.') })
      return
    }
    setState({ kind: 'saving', text: '' })
    try {
      await request('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: form.current, newPassword: form.next }) })
      setForm({ current: '', next: '', again: '' })
      setState({ kind: 'ok', text: tr('اتغيّرت كلمة المرور.', 'Password updated successfully.') })
    } catch (error) {
      setState({ kind: 'error', text: error instanceof Error && error.message ? error.message : tr('ماقدرناش نغيّر كلمة المرور، جرّب تاني.', 'Could not change password. Please try again.') })
    }
  }

  const cancel = () => {
    setState({ kind: 'idle', text: '' })
    if (onClose) onClose()
    else setOpen(false)
  }

  const formNode = (
    <form onSubmit={(e) => void submit(e)} className="portal-form">
      <label>{tr('كلمة المرور الحالية', 'Current Password')}<input type="password" autoComplete="current-password" required value={form.current} onChange={set('current')} /></label>
      <label>{tr('كلمة المرور الجديدة', 'New Password')} <small>({tr(passwordHint(), `at least ${MIN_PASSWORD_LENGTH} characters`)})</small><input type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={200} value={form.next} onChange={set('next')} /></label>
      <label>{tr('تأكيد كلمة المرور الجديدة', 'Confirm New Password')}<input type="password" autoComplete="new-password" required value={form.again} onChange={set('again')} /></label>
      {state.kind !== 'idle' && state.kind !== 'saving' && <p role={state.kind === 'error' ? 'alert' : 'status'} className={'portal-note ' + state.kind}>{state.text}</p>}
      <div className="portal-row"><button type="submit" className="portal-btn" disabled={state.kind === 'saving'}>{state.kind === 'saving' ? tr('بنحفظ…', 'Saving…') : tr('حفظ', 'Save')}</button><button type="button" className="portal-btn secondary" onClick={cancel}>{tr('إلغاء', 'Cancel')}</button></div>
    </form>
  )

  if (embedded) return formNode

  return <section className="portal-card" aria-labelledby="portal-pw-title" data-portal-section="password">
    <h2 id="portal-pw-title"><KeyRound size={20} aria-hidden="true" /> {tr('حسابي', 'My Account')}</h2>
    {!open && <button type="button" className="portal-btn secondary" onClick={() => setOpen(true)}>{tr('تغيير كلمة المرور', 'Change Password')}</button>}
    {open && formNode}
  </section>
}
