import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { surfaceFromPath } from '../../lib/assistantChat'

const AssistantDrawer = lazy(() => import('./AssistantDrawer'))

/** The assistant is on every portal (public pages, login, student, teacher, supervisor, admin) in its own small root,
 *  so a failure here never takes a page down. The server decides what it may say from the real session. */
export function mountAssistant(path: string = window.location.pathname): void {
  const surface = surfaceFromPath(path)
  if (!surface || document.getElementById('dar-assistant-root')) return
  const host = document.createElement('div')
  host.id = 'dar-assistant-root'
  document.body.appendChild(host)
  createRoot(host).render(<Suspense fallback={null}><AssistantDrawer surface={surface} /></Suspense>)
}
