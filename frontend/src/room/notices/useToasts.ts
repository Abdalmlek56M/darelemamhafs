import { useCallback, useEffect, useState } from 'react'

export const TOAST_MS = 4500
export const LEAVE_MS = 220
export const MAX_VISIBLE = 3

export type Toast = {
  /** Notices with the same key are shown as one, with a count. */
  key: string
  text: string
  tone: 'info' | 'chat' | 'warning'
  count: number
  leaving: boolean
  onOpen?: () => void
}

export type ToastInput = Pick<Toast, 'key' | 'text' | 'tone' | 'onOpen'>

/** Newest first; a repeat refreshes the earlier one and adds to its count. */
export function addToast(list: Toast[], input: ToastInput): Toast[] {
  const earlier = list.find((toast) => toast.key === input.key)
  const next = { ...input, count: (earlier?.count ?? 0) + 1, leaving: false }
  return [next, ...list.filter((toast) => toast.key !== input.key)]
}

/** A short queue of notices. Only a few show at once; the rest wait their turn. */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((input: ToastInput) => setToasts((list) => addToast(list, input)), [])
  /** Takes away every notice of one kind at once, shown or waiting. */
  const removeTone = useCallback((tone: Toast['tone']) => setToasts((list) =>
    (list.some((toast) => toast.tone === tone) ? list.filter((toast) => toast.tone !== tone) : list)), [])
  const dismiss = useCallback((key: string) => {
    setToasts((list) => list.map((toast) => (toast.key === key ? { ...toast, leaving: true } : toast)))
    window.setTimeout(() => setToasts((list) => list.filter((toast) => !(toast.key === key && toast.leaving))), LEAVE_MS)
  }, [])

  // The oldest waiting notices are shown first as places free up.
  const visible = toasts.slice(-MAX_VISIBLE)
  return { toasts: visible, waiting: toasts.length - visible.length, push, dismiss, removeTone }
}

export type Toasts = ReturnType<typeof useToasts>

/** Starts the countdown of one visible notice; a repeat starts it again. */
export function useToastTimer(toast: Toast, dismiss: (key: string) => void) {
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(toast.key), TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [toast.key, toast.count, dismiss])
}
