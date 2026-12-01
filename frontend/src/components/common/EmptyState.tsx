import type { ReactNode } from 'react'

type Props = { icon: ReactNode; title: string; text: string; action?: ReactNode }

/** Empty list. `text` says what to do next; `action` is the button that does it, when the user may. */
function Empty({ icon, title, text, action }: Props) {
  return <div className="empty-state"><span className="empty-icon">{icon}</span><strong>{title}</strong><p>{text}</p>{action}</div>
}

export default Empty
