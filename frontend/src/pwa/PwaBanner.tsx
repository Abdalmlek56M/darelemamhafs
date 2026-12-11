import { useEffect, useState } from 'react'
import { Download, RefreshCw, Share, X } from 'lucide-react'
import { installMode, isIosSafari, readDismissed, writeDismissed } from './installLogic'
import './pwa.css'

type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

/** Two small hints, never blocking: "install the app" and "a new version is ready". */
export default function PwaBanner({ surface }: { surface: string }) {
  const [promptEvent, setPromptEvent] = useState<InstallEvent | null>(null)
  const [dismissedAt, setDismissedAt] = useState<number | null>(() => readDismissed(window.localStorage))
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)

  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setPromptEvent(event as InstallEvent) }
    const onInstalled = () => setPromptEvent(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    let reloading = false
    const onChange = () => { if (!reloading) { reloading = true; window.location.reload() } }
    const watch = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting)
      reg.addEventListener('updatefound', () => {
        const next = reg.installing
        next?.addEventListener('statechange', () => { if (next.state === 'installed' && navigator.serviceWorker.controller) setWaiting(next) })
      })
    }
    void navigator.serviceWorker.getRegistration().then((reg) => { if (reg) watch(reg) })
    navigator.serviceWorker.addEventListener('controllerchange', onChange)
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange)
  }, [])

  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
  const { ios, safari } = isIosSafari(navigator.userAgent, navigator.vendor)
  const mode = installMode({ standalone, ios, safari, hasPrompt: promptEvent !== null, dismissedAt, now: Date.now(), surface })
  const [showSteps, setShowSteps] = useState(false)

  const snooze = () => { const now = Date.now(); writeDismissed(window.localStorage, now); setDismissedAt(now) }
  async function install() {
    if (!promptEvent) return
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice.catch(() => null)
    setPromptEvent(null)
    if (choice?.outcome === 'dismissed') snooze()
  }

  if (waiting) return <div className="pwa-banner" role="status">
    <RefreshCw size={18} aria-hidden="true" /><span>فيه نسخة أحدث من التطبيق.</span>
    <button type="button" className="pwa-go" onClick={() => waiting.postMessage({ type: 'SKIP_WAITING' })}>حدّث دلوقتي</button>
  </div>
  if (!mode) return null
  return <div className="pwa-banner" role="region" aria-label="تثبيت التطبيق">
    <Download size={18} aria-hidden="true" />
    {mode === 'prompt' && <><span>ثبّت التطبيق على جهازك وافتحه زي أي تطبيق.</span><button type="button" className="pwa-go" onClick={() => void install()}>تثبيت</button></>}
    {mode === 'ios' && (showSteps
      ? <span>اضغط <Share size={14} aria-label="زر المشاركة" /> ثم «إضافة إلى الشاشة الرئيسية».</span>
      : <><span>ثبّت التطبيق على الآيفون.</span><button type="button" className="pwa-go" onClick={() => setShowSteps(true)}>إزاي؟</button></>)}
    <button type="button" className="pwa-x" aria-label="مش دلوقتي" onClick={snooze}><X size={16} /></button>
  </div>
}
