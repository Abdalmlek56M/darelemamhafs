import { useEffect, useRef, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import { request } from '../services/apiClient'
import { useLocale } from '../i18n'
import CompleteProfileGate from './CompleteProfileGate'
import './profile-review.css'

type Props = { userId: string; management?: boolean; onSaved?: (name: string) => void }
type Status = { id: string; profileCompleted: boolean; reviewRequestedAt?: string | null }

export default function ProfileReminder({ userId, management = false, onSaved }: Props) {
  const { tr } = useLocale()
  const endpoint = management ? '/api/auth/my-profile' : '/api/v1/auth/me/profile'
  const [profile, setProfile] = useState<Status | null>(null)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    let active = true
    if (!userId) return
    request<Status>(endpoint).then(data => {
      if (active && data.id === userId) setProfile(data)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [endpoint, userId, retry])
  useEffect(() => { if (open) dialog.current?.showModal() }, [open])

  if (failed) return <div className="review-banner" role="alert">
    {tr('تعذر التحقق من تحديثات الحساب.', 'Could not check profile updates.')}
    <button onClick={() => { setFailed(false); setRetry(n => n + 1) }}>{tr('إعادة المحاولة', 'Retry')}</button>
  </div>
  if (saved) return <div className="review-banner" role="status">{tr('تم تحديث بياناتك بنجاح.', 'Your profile was updated.')}</div>
  if (!profile || profile.id !== userId || (profile.profileCompleted !== false && !profile.reviewRequestedAt)) return null
  return <aside className="review-banner" aria-label={tr('مراجعة الحساب', 'Profile review')}>
    <ClipboardCheck size={23} aria-hidden="true" />
    <div>
      <strong>{profile.reviewRequestedAt ? tr('طلبت الإدارة مراجعة بياناتك', 'The team requested a profile review') : tr('بعض بيانات حسابك ناقصة', 'Some profile details are missing')}</strong>
      <small>{tr('يمكنك التأجيل حتى تفتح حسابك مرة أخرى.', 'You can postpone until you reopen your account.')}</small>
    </div>
    <button type="button" className="review-primary" onClick={() => setOpen(true)}>{tr('تحديث بياناتي', 'Update profile')}</button>
    <button type="button" onClick={() => setProfile(null)}>{tr('لاحقًا', 'Later')}</button>
    {open && <dialog ref={dialog} className="review-dialog" aria-label={tr('تحديث بيانات الحساب', 'Update account details')}
      onClose={() => setOpen(false)}>
      <CompleteProfileGate endpoint={endpoint} userId={userId} onCancel={() => dialog.current?.close()}
        onCompleted={name => { setOpen(false); setSaved(true); onSaved?.(name) }} />
    </dialog>}
  </aside>
}
