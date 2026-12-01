import { useState } from 'react'
import { teacherApi, TeacherApiError } from './teacherApi'
import { openAfterAwait } from '../lib/openAfterAwait'

type Props = {
  recipientType: 'teacher' | 'student_guardian'
  recipientId: string
  templateKey: 'absence' | 'unpaid' | 'teacher_followup' | 'student_followup'
  canCommunicate: boolean
  demo?: boolean
  label?: string
}

export default function WhatsAppButton({ recipientType, recipientId, templateKey, canCommunicate, demo = false, label = 'واتساب' }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [blockedHref, setBlockedHref] = useState<string | null>(null)

  if (!canCommunicate) return null

  const open = async () => {
    if (demo) { setError('الوضع التجريبي — الإرسال معطل.'); return }
    setBusy(true)
    setError(null)
    setBlockedHref(null)
    try {
      const result = await openAfterAwait(async () => (await teacherApi.whatsapp(recipientType, recipientId, templateKey)).href)
      if (!result.opened) setBlockedHref(result.url)
    } catch (err) {
      setError(err instanceof TeacherApiError ? err.message : 'تعذر تجهيز رسالة واتساب.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="sup-wa-wrap">
      <button type="button" className="sup-wa" onClick={() => void open()} disabled={busy} title={error ?? undefined}>
        {busy ? 'جارٍ التحقق…' : label}
      </button>
      {error && <small className="sup-wa-error">{error}</small>}
      {blockedHref && <a className="sup-wa-error" href={blockedHref} target="_blank" rel="noopener noreferrer">المتصفح منع فتح النافذة. اضغط هنا لفتح واتساب</a>}
    </span>
  )
}
