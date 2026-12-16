import { type FormEvent, type RefObject } from 'react'
import { Lock, Pin, Send, Trash2, Unlock } from 'lucide-react'
import { useLocale } from '../i18n'
import type { CircleHubSummary, CircleMessage } from './circleHubApi'

type Props = {
  hub: CircleHubSummary
  chatText: string
  setChatText: (v: string) => void
  sendingChat: boolean
  lockingChat: boolean
  chatEndRef: RefObject<HTMLDivElement | null>
  roleLabel: (role: string) => string
  formatWhen: (iso: string, isEn: boolean) => string
  onToggleLock: () => void
  onPinMessage: (msg: CircleMessage) => void
  onDeleteMessage: (id: string) => void
  onSendMessage: (e: FormEvent) => void
}

export default function CircleHubChatTab({
  hub, chatText, setChatText, sendingChat, lockingChat, chatEndRef,
  roleLabel, formatWhen, onToggleLock, onPinMessage, onDeleteMessage, onSendMessage,
}: Props) {
  const { isEn, tr } = useLocale()
  return (
    <section className="ch-chat-shell">
      <div className="ch-chat-bar">
        <div>
          <strong>{tr('شات الحلقة', 'Circle Chat')}</strong>
          <small style={{ display: 'block', color: 'var(--muted)' }}>
            {hub.chatLocked
              ? tr('الشات مقفول مؤقتًا (القراءة متاحة للجميع، والكتابة للمعلم والإشراف فقط).', 'Chat is temporarily locked (everyone can read; only teachers & supervisors can post).')
              : tr('متاح للتواصل بين المعلم والطلاب داخل الحلقة.', 'Open for communication between teachers and students in this circle.')}
          </small>
        </div>
        {hub.canModerate && (
          <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" disabled={lockingChat} onClick={onToggleLock}>
            {hub.chatLocked ? <><Unlock size={15} /> {tr('فتح الشات للطلاب', 'Unlock Chat')}</> : <><Lock size={15} /> {tr('قفل الشات مؤقتًا', 'Lock Chat')}</>}
          </button>
        )}
      </div>

      <div className="ch-chat-log" role="log" aria-live="polite">
        {hub.messages.length === 0 ? (
          <p style={{ margin: 'auto', color: 'var(--muted)' }}>{tr('لا توجد رسائل بعد. ابدأ التحية مع أعضاء الحلقة!', 'No messages yet. Say salam to your circle!')}</p>
        ) : (
          hub.messages.map((msg) => {
            const isStaff = msg.authorRole === 'admin' || msg.authorRole === 'supervisor' || msg.authorRole === 'teacher'
            return (
              <div key={msg.id} className={`ch-msg${isStaff ? ' is-staff' : ''}${msg.isPinned ? ' is-pinned' : ''}`}>
                <div className="ch-msg-meta">
                  <span>
                    <strong>{msg.authorName}</strong>{' '}
                    <span className="ch-pill" style={{ padding: '2px 8px', fontSize: 12 }}>{roleLabel(msg.authorRole)}</span>
                    {msg.isPinned && <span style={{ marginInlineStart: 6 }}>📌</span>}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <small>{formatWhen(msg.createdAt, isEn)}</small>
                    {hub.canModerate && (
                      <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" style={{ minHeight: 32, padding: '4px 8px' }} onClick={() => onPinMessage(msg)} title={tr('تثبيت', 'Pin')}>
                        <Pin size={13} />
                      </button>
                    )}
                    {hub.canModerate && (
                      <button type="button" className="ch-btn ch-btn-sm ch-btn-danger" style={{ minHeight: 32, padding: '4px 8px' }} onClick={() => onDeleteMessage(msg.id)} title={tr('حذف', 'Delete')}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </span>
                </div>
                <p className="ch-msg-text">{msg.body}</p>
              </div>
            )
          })
        )}
        <div ref={chatEndRef} />
      </div>

      {hub.canPostChat ? (
        <form className="ch-chat-composer" onSubmit={onSendMessage}>
          <input
            className="ch-input"
            maxLength={2000}
            placeholder={tr('اكتب رسالتك في شات الحلقة…', 'Write a message to the circle…')}
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
          />
          <button type="submit" className="ch-btn ch-btn-primary" disabled={sendingChat || !chatText.trim()}>
            <Send size={16} /> {tr('إرسال', 'Send')}
          </button>
        </form>
      ) : (
        <div className="ch-chat-composer" style={{ justifyContent: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
          <Lock size={15} /> {tr('شات الحلقة مقفول مؤقتًا من المعلم أو الإشراف.', 'Circle chat is temporarily locked by the teacher or supervisor.')}
        </div>
      )}
    </section>
  )
}
