import { createRoot } from 'react-dom/client'
import PwaBanner from './PwaBanner'

/** The install / update hints live in their own small root so they can never break a page. */
export function mountPwa(path: string = window.location.pathname): void {
  if (document.getElementById('dar-pwa-root')) return
  const host = document.createElement('div')
  host.id = 'dar-pwa-root'
  document.body.appendChild(host)
  const surface = path === '/room' || path.startsWith('/room/') ? 'room' : 'app'
  createRoot(host).render(<PwaBanner surface={surface} />)
}
