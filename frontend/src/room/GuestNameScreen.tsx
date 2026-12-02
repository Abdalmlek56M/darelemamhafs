import { useState, type FormEvent } from 'react'
import { DoorOpen } from 'lucide-react'
import './room-guest.css'

type Props = {
  inviteCode: string
  roomTitle: string
  onJoin: (name: string) => Promise<void>
}

/** The first screen for someone without an account: a name, then the waiting room. */
export default function GuestNameScreen({ inviteCode, roomTitle, onJoin }: Props) {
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
      setError(err instanceof Error ? err.message : 'تعذر إرسال الطلب. حاول مرة أخرى.')
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen" dir="rtl">
      <form className="auth-card glass room-guest-form" onSubmit={(event) => void submit(event)}>
        <DoorOpen size={28} aria-hidden="true" />
        <h1>الدخول كضيف</h1>
        <p>«{roomTitle}» — اكتب اسمك، وستدخل بعد موافقة المعلمة أو المشرفة.</p>
        <label className="room-guest-field">
          <span>اسمك</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" autoFocus />
        </label>
        {error && <p className="room-guest-error" role="alert">{error}</p>}
        <button type="submit" className="primary-button full-width" disabled={!ready || busy}>
          {busy ? 'جارٍ الإرسال…' : 'طلب الدخول'}
        </button>
        <a className="secondary-button full-width" href={`/login?next=${encodeURIComponent(`/room/${inviteCode}`)}`}>
          عندي حساب — تسجيل الدخول
        </a>
      </form>
    </div>
  )
}
