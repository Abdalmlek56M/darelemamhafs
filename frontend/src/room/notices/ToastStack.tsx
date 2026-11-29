import type { ReactNode } from 'react'
import { useToastTimer, type Toast, type Toasts } from './useToasts'
import '../room-notices.css'

function ToastCard({ toast, dismiss }: { toast: Toast; dismiss: (key: string) => void }) {
  useToastTimer(toast, dismiss)
  return (
    <button
      type="button"
      className={`room-toast is-${toast.tone}${toast.tone === 'chat' ? ' room-chat-toast' : ''}${toast.leaving ? ' is-leaving' : ''}`}
      onClick={() => { toast.onOpen?.(); dismiss(toast.key) }}
    >
      <span>{toast.text}</span>
      {toast.count > 1 && <em aria-label={`${toast.count} مرات`}>{toast.count}</em>}
    </button>
  )
}

/**
 * One column for everything that pops up, so nothing covers anything else: new notices above,
 * then the requests that wait for the host's answer.
 */
export default function ToastStack({ toasts, requests }: { toasts: Toasts; requests?: ReactNode }) {
  return (
    <div className="room-notices">
      <div className="room-toast-list" aria-live="polite">
        {toasts.toasts.map((toast) => <ToastCard key={toast.key} toast={toast} dismiss={toasts.dismiss} />)}
        {toasts.waiting > 0 && <span className="room-toast-more">+{toasts.waiting}</span>}
      </div>
      {requests}
    </div>
  )
}
