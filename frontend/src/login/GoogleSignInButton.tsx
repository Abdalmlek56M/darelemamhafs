import { useEffect, useRef, useState } from 'react'

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: { client_id: string; callback: (res: { credential?: string }) => void; ux_mode?: string }) => void
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void
        }
      }
    }
  }
}

type Props = {
  clientId: string
  disabled?: boolean
  text?: 'signin_with' | 'signup_with' | 'continue_with'
  onCredential: (idToken: string) => void
}

const GSI_SRC = 'https://accounts.google.com/gsi/client'

export default function GoogleSignInButton({ clientId, disabled, text = 'continue_with', onCredential }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const cbRef = useRef(onCredential)
  cbRef.current = onCredential
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!clientId) return
    let cancelled = false

    const mount = () => {
      if (cancelled || !hostRef.current || !window.google?.accounts?.id) return
      hostRef.current.innerHTML = ''
      window.google.accounts.id.initialize({
        client_id: clientId,
        ux_mode: 'popup',
        callback: (res) => {
          if (res?.credential) cbRef.current(res.credential)
        },
      })
      window.google.accounts.id.renderButton(hostRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text,
        locale: 'ar',
        width: Math.min(340, Math.max(240, hostRef.current.clientWidth || 320)),
      })
    }

    if (window.google?.accounts?.id) {
      mount()
      return () => { cancelled = true }
    }

    let script = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`)
    const onLoad = () => mount()
    const onError = () => { if (!cancelled) setFailed(true) }
    if (!script) {
      script = document.createElement('script')
      script.src = GSI_SRC
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }
    script.addEventListener('load', onLoad)
    script.addEventListener('error', onError)
    return () => {
      cancelled = true
      script?.removeEventListener('load', onLoad)
      script?.removeEventListener('error', onError)
    }
  }, [clientId, text])

  if (!clientId || failed) return null

  return (
    <div className="google-auth-wrap" aria-disabled={disabled ? 'true' : undefined}>
      <div className="google-divider"><span>أو</span></div>
      <div ref={hostRef} className="google-btn-slot" />
    </div>
  )
}
