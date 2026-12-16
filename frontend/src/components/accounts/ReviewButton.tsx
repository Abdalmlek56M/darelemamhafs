import { useEffect, useState } from 'react'
import { request } from '../../services/apiClient'
import type { AdminUser } from '../../domain/types'
import '../../portal/profile-review.css'

type Account = Pick<AdminUser, 'id' | 'displayName' | 'username' | 'isActive' | 'isLocked' | 'reviewRequestedAt'>
export default function ReviewButton({ user, onSent }: { user: Account; onSent?: () => void }) {
  const [state, setState] = useState<'idle' | 'confirm' | 'sending' | 'sent' | 'error'>('idle')
  useEffect(() => {
    if (user.reviewRequestedAt) setState('idle')
  }, [user.reviewRequestedAt])
  if (!user.isActive || user.isLocked) return null
  if (user.reviewRequestedAt || state === 'sent') return <small role="status" className="review-pending">بانتظار التحديث</small>

  async function send() {
    if (state === 'sending') return
    setState('sending')
    try {
      await request('/api/admin/users/' + user.id + '/profile-review', { method: 'POST' })
      setState('sent')
      onSent?.()
    } catch { setState('error') }
  }
  return <div className="review-request">
    {state === 'idle'
      ? <button type="button" onClick={() => setState('confirm')}>طلب تحديث البيانات</button>
      : <>
        <small>سيظهر طلب مراجعة البيانات عند فتح حساب {user.displayName} <bdi>@{user.username}</bdi>.</small>
        {state === 'error' && <small role="alert">تعذّر إرسال الطلب. تحقّق من الصلاحيات وحالة الحساب.</small>}
        <button type="button" disabled={state === 'sending'} onClick={() => void send()}>
          {state === 'sending' ? 'جارٍ الإرسال…' : 'تأكيد الطلب'}
        </button>
        <button type="button" disabled={state === 'sending'} onClick={() => setState('idle')}>إلغاء</button>
      </>}
  </div>
}
