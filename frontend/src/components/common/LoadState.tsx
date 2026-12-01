import type { ReactNode } from 'react'

type Props = {
  /** What is being loaded, in Arabic, used in the messages ("الطلاب"). */
  what: string
  loading: boolean
  /** Server or network message. Truthy means the last request failed. */
  error: string | null | undefined
  /** True when there is already something to show (stale rows stay visible under an error banner). */
  hasData: boolean
  onRetry: () => void
  children: ReactNode
}

export function LoadFailure({ what, message, onRetry }: { what: string; message?: string | null; onRetry: () => void }) {
  return (
    <div className="load-state load-state-error" role="alert">
      <strong>تعذر تحميل {what}</strong>
      <p>تأكد من الاتصال بالإنترنت ثم اضغط «حاول تاني». لم يحدث أي تغيير في بياناتك.</p>
      {message && <small>{message}</small>}
      <button type="button" className="secondary-button" onClick={onRetry}>حاول تاني</button>
    </div>
  )
}

export function LoadingNote({ what }: { what: string }) {
  return (
    <div className="load-state" role="status" aria-live="polite">
      <span className="load-spinner" aria-hidden="true" />
      <p>جارٍ تحميل {what}…</p>
    </div>
  )
}

/**
 * One honest state for every list: loading, failed with a retry, or the content.
 * It never lets an empty list stand in for a failed or still running request.
 * The caller renders its own empty state as the child (it knows what to do next).
 */
export default function LoadState({ what, loading, error, hasData, onRetry, children }: Props) {
  if (error && !hasData) return <LoadFailure what={what} message={error} onRetry={onRetry} />
  if (loading && !hasData) return <LoadingNote what={what} />
  return (
    <>
      {error && hasData && <LoadFailure what={what} message={error} onRetry={onRetry} />}
      {children}
    </>
  )
}
