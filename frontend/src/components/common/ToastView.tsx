import { useEffect, useRef } from 'react'
import { AnimatePresence, m as motion } from 'framer-motion'
import { CheckCircle2, AlertCircle, Bell, X } from 'lucide-react'
import type { Notice } from '../../domain/types'

/** Success and info messages hide by themselves; an error stays until it is closed (long enough to read and act on). */
export const TOAST_AUTO_HIDE_MS = 4500

function ToastView({ toast, clear }: { toast: Notice | null; clear: () => void }) {
  const clearRef = useRef(clear)
  clearRef.current = clear
  useEffect(() => {
    if (!toast || toast.tone === 'error') return
    const timer = window.setTimeout(() => clearRef.current(), TOAST_AUTO_HIDE_MS)
    return () => window.clearTimeout(timer)
    // A new message (new object) restarts the timer.
  }, [toast])

  if (!toast) return null
  return <AnimatePresence><motion.div className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>{toast.tone === 'success' ? <CheckCircle2 size={18} /> : toast.tone === 'error' ? <AlertCircle size={18} /> : <Bell size={18} />}<span>{toast.text}</span><button type="button" onClick={clear} aria-label="إغلاق التنبيه"><X size={15} /></button></motion.div></AnimatePresence>
}

export default ToastView
