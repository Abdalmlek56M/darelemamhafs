import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Lock, Send } from 'lucide-react'
import RoomConfirmDialog from '../RoomConfirmDialog'
import { findCommand, matchingCommands, type ChatCommand } from './commands'

export const MAX_MESSAGE = 500
const MAX_INPUT_HEIGHT = 120

type Props = {
  isHost: boolean
  locked: boolean
  /** Resolves to false when the message was not delivered. */
  onSend: (text: string) => Promise<boolean | void>
  onCommand: (name: string) => void
}

/** Enter sends, Shift+Enter starts a new line, "/" opens the commands. */
export default function ChatComposer({ isHost, locked, onSend, onCommand }: Props) {
  const [draft, setDraft] = useState('')
  const [highlight, setHighlight] = useState(0)
  const [pending, setPending] = useState<ChatCommand | null>(null)
  const ref = useRef<HTMLTextAreaElement | null>(null)
  const closed = locked && !isHost
  const menu = matchingCommands(draft, isHost)
  const active = menu[Math.min(highlight, menu.length - 1)]

  useLayoutEffect(() => {
    const input = ref.current
    if (!input) return
    input.style.height = 'auto'
    if (input.scrollHeight > 0) input.style.height = `${Math.min(input.scrollHeight, MAX_INPUT_HEIGHT)}px`
  }, [draft])

  const run = (command: ChatCommand) => {
    setDraft('')
    if (command.confirm) setPending(command)
    else onCommand(command.name)
  }

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    const text = draft.trim()
    if (!text || closed) return
    const command = findCommand(text, isHost)
    if (command) { run(command); return }
    setDraft('')
    // An undelivered message returns to the box, unless something else was typed meanwhile.
    if (await onSend(text) === false) setDraft((current) => current || text)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (menu.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      setHighlight((current) => (current + (e.key === 'ArrowDown' ? 1 : menu.length - 1)) % menu.length)
    } else if (menu.length > 0 && e.key === 'Escape') {
      e.preventDefault()
      setDraft('')
    } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (active) run(active)
      else void submit()
    }
  }

  if (closed) {
    return <p className="room-chat-closed" role="status"><Lock size={15} aria-hidden="true" /> المضيف أغلق المحادثة. يمكنك القراءة فقط.</p>
  }

  return (
    <div className="room-chat-composer">
      {locked && <p className="room-chat-hint">المحادثة مغلقة للمشاركين. اكتب /unlock-chat لفتحها.</p>}
      {menu.length > 0 && (
        <ul className="room-command-menu" role="listbox" aria-label="الأوامر">
          {menu.map((command) => (
            <li key={command.name} role="option" aria-selected={command === active}>
              <button type="button" onClick={() => run(command)}>
                <strong dir="ltr">/{command.name}</strong><span>{command.description}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="room-chat-form" onSubmit={(e) => void submit(e)}>
        <textarea
          ref={ref}
          rows={1}
          dir={draft ? 'auto' : 'rtl'}
          value={draft}
          maxLength={MAX_MESSAGE}
          aria-label="رسالة"
          placeholder={isHost ? 'اكتب رسالة، أو / للأوامر' : 'اكتب رسالة…'}
          enterKeyHint="send"
          onChange={(e) => { setDraft(e.target.value); setHighlight(0) }}
          onKeyDown={onKeyDown}
        />
        <button type="submit" className="room-chat-send" aria-label="إرسال" disabled={!draft.trim()}
          // Keeps the phone keyboard open when the button is tapped.
          onPointerDown={(e) => e.preventDefault()}>
          <Send size={17} aria-hidden="true" />
        </button>
      </form>
      {pending?.confirm && (
        <RoomConfirmDialog
          title={pending.confirm.title}
          message={pending.confirm.message}
          confirmLabel={pending.confirm.label}
          onCancel={() => setPending(null)}
          onConfirm={() => { setPending(null); onCommand(pending.name) }}
        />
      )}
    </div>
  )
}
