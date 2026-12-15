import { useState, type FormEvent } from 'react'
import { DoorOpen } from 'lucide-react'
import { useLocale } from '../i18n'
import './room-guest.css'

type Props = {
  inviteCode: string
  roomTitle: string
  onJoin: (name: string) => Promise<void>
}

/** The first screen for someone without an account: a name, then the waiting room. */
export default function GuestNameScreen({ inviteCode, roomTitle, onJoin }: Props) {
  const { dir, tr } = useLocale()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = name.trim().length >= 2

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      await onJoin(name.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('تعذر إرسال الطلب. حاول مرة أخرى.', 'Could not send request. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen" dir={dir}>
      <form className="auth-card glass room-guest-form" onSubmit={(event) => void submit(event)}>
        <DoorOpen size={28} aria-hidden="true" />
        <h1>{tr('الدخول كضيف', 'Join as Guest')}</h1>
        <p>{tr(`«${roomTitle}» — اكتب اسمك، وستدخل بعد موافقة المعلم أو المشرف.`, `"${roomTitle}" — enter your name and you will join once approved by the teacher or supervisor.`)}</p>
        <label className="room-guest-field">
          <span>{tr('اسمك', 'Your Name')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" autoFocus />
        </label>
        {error && <p className="room-guest-error" role="alert">{error}</p>}
        <button type="submit" className="primary-button full-width" disabled={!ready || busy}>
          {busy ? tr('جارٍ الإرسال…', 'Sending…') : tr('طلب الدخول', 'Request to Join')}
        </button>
        <a className="secondary-button full-width" href={`/login?next=${encodeURIComponent(`/room/${inviteCode}`)}`}>
          {tr('عندي حساب — تسجيل الدخول', 'I have an account — Sign In')}
        </a>
      </form>
    </div>
  )
}
