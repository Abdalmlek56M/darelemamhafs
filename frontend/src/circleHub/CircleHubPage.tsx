import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight, BookOpen, Check, Copy, Download, ExternalLink, FileText, GraduationCap,
  Link2, Lock, MessageSquare, Paperclip, Pin, RefreshCw, Send, Share2, Trash2, Unlock,
  UserCheck, Users, Video,
} from 'lucide-react'
import ThemeToggle from '../components/common/ThemeToggle'
import { roomApi } from '../room/roomApi'
import CircleJoinRequestsPanel from './CircleJoinRequestsPanel'
import {
  buildInviteUrl,
  circleHubApi,
  type CircleHubSummary,
  type CircleMessage,
  type CirclePostKind,
} from './circleHubApi'
import './circleHub.css'

const POST_KIND_LABEL: Record<CirclePostKind, string> = {
  announcement: 'إعلان',
  lesson: 'درس / مقرر',
  assignment: 'واجب',
  resource: 'ملف / مرجع',
}

const ROLE_LABEL: Record<string, string> = {
  admin: 'الإدارة',
  supervisor: 'الإشراف',
  teacher: 'المعلم',
  student: 'طالب',
  guardian: 'ولي أمر',
}

function formatBytes(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })
  } catch {
    return iso
  }
}

export default function CircleHubPage({ circleId }: { circleId: string }) {
  const [hub, setHub] = useState<CircleHubSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'content' | 'chat' | 'requests' | 'invite'>('content')
  const [copied, setCopied] = useState(false)
  const [openingLive, setOpeningLive] = useState(false)

  // Post composer state (staff/teacher only)
  const [postKind, setPostKind] = useState<CirclePostKind>('lesson')
  const [postTitle, setPostTitle] = useState('')
  const [postBody, setPostBody] = useState('')
  const [postLink, setPostLink] = useState('')
  const [postFile, setPostFile] = useState<File | null>(null)
  const [postPinned, setPostPinned] = useState(false)
  const [posting, setPosting] = useState(false)

  // Chat state
  const [chatText, setChatText] = useState('')
  const [sendingChat, setSendingChat] = useState(false)
  const [lockingChat, setLockingChat] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  // Invite settings state
  const [descDraft, setDescDraft] = useState('')
  const [savingInvite, setSavingInvite] = useState(false)

  const loadHub = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError(null)
    try {
      const data = await circleHubApi.getHub(circleId)
      setHub(data)
      setDescDraft(data.description ?? '')
      document.title = `${data.circleName} — مساحة الحلقة`
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'تعذّر فتح مساحة الحلقة.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [circleId])

  useEffect(() => { void loadHub() }, [loadHub])

  // Gentle chat polling when the chat tab is active
  useEffect(() => {
    if (tab !== 'chat' || !hub) return
    const timer = window.setInterval(() => {
      void circleHubApi.listMessages(circleId)
        .then((messages) => setHub((prev) => (prev ? { ...prev, messages } : prev)))
        .catch(() => { /* transient */ })
    }, 8000)
    return () => window.clearInterval(timer)
  }, [tab, circleId, Boolean(hub)])

  useEffect(() => {
    if (tab === 'chat') chatEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' })
  }, [tab, hub?.messages.length])

  const copyInvite = async () => {
    if (!hub?.inviteCode) return
    try {
      await navigator.clipboard.writeText(buildInviteUrl(hub.inviteCode))
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch { /* ignore */ }
  }

  const joinOrOpenLive = async () => {
    if (!hub) return
    if (hub.liveRoomCode) {
      window.location.assign(`/room/${hub.liveRoomCode}`)
      return
    }
    if (!hub.canModerate) return
    setOpeningLive(true)
    try {
      const room = await roomApi.openCircleRoom({ circleId: hub.circleId })
      window.location.assign(`/room/${room.inviteCode}`)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'تعذّر فتح غرفة الحلقة المباشرة.')
    } finally {
      setOpeningLive(false)
    }
  }

  const submitPost = async (event: FormEvent) => {
    event.preventDefault()
    if (!postTitle.trim()) return
    setPosting(true)
    setError(null)
    try {
      const created = await circleHubApi.createPost(circleId, {
        kind: postKind,
        title: postTitle.trim(),
        body: postBody.trim() || undefined,
        linkUrl: postLink.trim() || undefined,
        isPinned: postPinned,
        file: postFile,
      })
      setHub((prev) => (prev ? { ...prev, posts: [created, ...prev.posts] } : prev))
      setPostTitle('')
      setPostBody('')
      setPostLink('')
      setPostFile(null)
      setPostPinned(false)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'تعذّر نشر المحتوى.')
    } finally {
      setPosting(false)
    }
  }

  const removePost = async (postId: string) => {
    try {
      await circleHubApi.deletePost(circleId, postId)
      setHub((prev) => (prev ? { ...prev, posts: prev.posts.filter((p) => p.id !== postId) } : prev))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر حذف المنشور.')
    }
  }

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault()
    const clean = chatText.trim()
    if (!clean || sendingChat) return
    setSendingChat(true)
    setError(null)
    try {
      const created = await circleHubApi.postMessage(circleId, clean)
      setHub((prev) => (prev ? { ...prev, messages: [...prev.messages, created] } : prev))
      setChatText('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر إرسال الرسالة.')
    } finally {
      setSendingChat(false)
    }
  }

  const toggleChatLock = async () => {
    if (!hub) return
    setLockingChat(true)
    try {
      const nextLocked = !hub.chatLocked
      await circleHubApi.setChatLock(circleId, nextLocked)
      setHub((prev) => (prev ? { ...prev, chatLocked: nextLocked, canPostChat: prev.canModerate || !nextLocked } : prev))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر تغيير حالة الشات.')
    } finally {
      setLockingChat(false)
    }
  }

  const pinMessage = async (msg: CircleMessage) => {
    try {
      await circleHubApi.togglePinMessage(circleId, msg.id)
      setHub((prev) => (prev
        ? { ...prev, messages: prev.messages.map((m) => (m.id === msg.id ? { ...m, isPinned: !m.isPinned } : m)) }
        : prev))
    } catch { /* ignore */ }
  }

  const deleteMessage = async (messageId: string) => {
    try {
      await circleHubApi.deleteMessage(circleId, messageId)
      setHub((prev) => (prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== messageId) } : prev))
    } catch { /* ignore */ }
  }

  const updateInvite = async (patch: { inviteEnabled?: boolean; regenerateCode?: boolean; description?: string }) => {
    setSavingInvite(true)
    setError(null)
    try {
      const updated = await circleHubApi.updateInviteSettings(circleId, patch)
      setHub((prev) => (prev
        ? { ...prev, inviteCode: updated.inviteCode, inviteEnabled: updated.inviteEnabled, description: updated.description }
        : prev))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر حفظ إعدادات الدعوة.')
    } finally {
      setSavingInvite(false)
    }
  }

  if (loading) {
    return (
      <div className="ch-page ch-center-wrap" dir="rtl">
        <p role="status" style={{ color: 'var(--muted)' }}>جارٍ فتح مساحة الحلقة…</p>
      </div>
    )
  }

  if (!hub) {
    return (
      <div className="ch-page ch-center-wrap" dir="rtl">
        <section className="ch-join-card">
          <div className="ch-status-banner is-bad" role="alert">
            <strong>تعذّر الوصول لمساحة الحلقة</strong>
            <span>{error || 'تأكد أنك مسجل الدخول ومنضم لهذه الحلقة.'}</span>
          </div>
          <a className="ch-btn ch-btn-primary" href="/portal">العودة إلى البوابة</a>
        </section>
      </div>
    )
  }

  const inviteUrl = hub.inviteCode ? buildInviteUrl(hub.inviteCode) : ''
  const waShareUrl = inviteUrl
    ? `https://wa.me/?text=${encodeURIComponent(`يسرّنا دعوتك للانضمام إلى حلقة "${hub.circleName}" في دار الإمام حفص للقرآن والتجويد:\n${inviteUrl}`)}`
    : ''

  return (
    <div className="ch-page" dir="rtl">
      <header className="ch-hub-top">
        <div className="ch-hub-top-inner">
          <div className="ch-hub-title">
            <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" onClick={() => (window.history.length > 1 ? window.history.back() : window.location.assign('/portal'))}>
              <ArrowRight size={16} /> عودة
            </button>
            <div>
              <h1>{hub.circleName}</h1>
              <small>
                {hub.teacherName ? `أ. ${hub.teacherName}` : 'بدون معلم'}
                {hub.scheduleText ? ` · ${hub.scheduleText}` : ''}
                {` · ${hub.activeStudentCount} طالب نشط`}
              </small>
            </div>
          </div>

          <div className="ch-hub-tools">
            {(hub.liveRoomCode || hub.canModerate) && (
              <button type="button" className="ch-btn ch-btn-sm ch-btn-primary" disabled={openingLive} onClick={() => void joinOrOpenLive()}>
                <Video size={16} /> {hub.liveRoomCode ? 'دخول الحصة المباشرة الآن' : 'فتح غرفة الحصة المباشرة'}
              </button>
            )}
            {hub.inviteCode && (
              <button type="button" className="ch-btn ch-btn-sm ch-btn-gold" onClick={() => void copyInvite()}>
                {copied ? <><Check size={15} /> تم النسخ</> : <><Copy size={15} /> نسخ رابط الدعوة</>}
              </button>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="ch-hub-main">
        {hub.description && <p className="ch-desc-box">{hub.description}</p>}
        {error && <div className="ch-status-banner is-bad" role="alert"><strong>{error}</strong></div>}

        <nav className="ch-tabs" role="tablist" aria-label="أقسام مساحة الحلقة">
          <button type="button" role="tab" aria-selected={tab === 'content'} className={`ch-tab ${tab === 'content' ? 'is-active' : ''}`} onClick={() => setTab('content')}>
            <BookOpen size={17} /> المحتوى والملفات ({hub.posts.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'chat'} className={`ch-tab ${tab === 'chat' ? 'is-active' : ''}`} onClick={() => setTab('chat')}>
            <MessageSquare size={17} /> شات الحلقة ({hub.messages.length})
            {hub.chatLocked && <Lock size={14} />}
          </button>
          {hub.canApproveRequests && (
            <button type="button" role="tab" aria-selected={tab === 'requests'} className={`ch-tab ${tab === 'requests' ? 'is-active' : ''}`} onClick={() => setTab('requests')}>
              <UserCheck size={17} /> طلبات الانضمام
              {hub.pendingRequestCount > 0 && <span className="ch-badge-count">{hub.pendingRequestCount}</span>}
            </button>
          )}
          {hub.canModerate && (
            <button type="button" role="tab" aria-selected={tab === 'invite'} className={`ch-tab ${tab === 'invite' ? 'is-active' : ''}`} onClick={() => setTab('invite')}>
              <Link2 size={17} /> رابط الدعوة والإعدادات
            </button>
          )}
        </nav>

        {tab === 'content' && (
          <div className="ch-posts-list">
            {hub.canModerate && (
              <section className="ch-card">
                <h2>نشر درس أو واجب أو ملف للحلقة</h2>
                <form className="ch-post-form" onSubmit={(e) => void submitPost(e)}>
                  <div className="ch-post-grid">
                    <select className="ch-select" value={postKind} onChange={(e) => setPostKind(e.target.value as CirclePostKind)}>
                      <option value="lesson">درس / مقرر</option>
                      <option value="announcement">إعلان</option>
                      <option value="assignment">واجب</option>
                      <option value="resource">ملف / مرجع</option>
                    </select>
                    <input
                      className="ch-input"
                      required
                      minLength={2}
                      maxLength={200}
                      placeholder="عنوان المنشور (مثال: مقرر حفظ الأسبوع الثاني — سورة آل عمران)"
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                    />
                  </div>
                  <textarea
                    className="ch-textarea"
                    maxLength={6000}
                    placeholder="التفاصيل، التعليمات، أو نص الواجب…"
                    value={postBody}
                    onChange={(e) => setPostBody(e.target.value)}
                  />
                  <div className="ch-post-grid">
                    <label className="ch-btn ch-btn-ghost ch-btn-sm" style={{ justifyContent: 'flex-start' }}>
                      <Paperclip size={15} />
                      <span>{postFile ? postFile.name : 'إرفاق ملف (PDF / صورة / صوت)'}</span>
                      <input
                        type="file"
                        hidden
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.mp3,.m4a,.wav,.ogg,.webm,.doc,.docx,.txt"
                        onChange={(e) => setPostFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    <input
                      className="ch-input"
                      type="url"
                      dir="ltr"
                      placeholder="رابط خارجي اختياري (https://...)"
                      value={postLink}
                      onChange={(e) => setPostLink(e.target.value)}
                    />
                  </div>
                  <div className="ch-post-head">
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13.5 }}>
                      <input type="checkbox" checked={postPinned} onChange={(e) => setPostPinned(e.target.checked)} />
                      <span>تثبيت في أعلى المحتوى</span>
                    </label>
                    <button type="submit" className="ch-btn ch-btn-primary ch-btn-sm" disabled={posting || !postTitle.trim()}>
                      {posting ? <RefreshCw className="spin" size={15} /> : <Send size={15} />} نشر للحلقة
                    </button>
                  </div>
                </form>
              </section>
            )}

            {hub.posts.length === 0 ? (
              <section className="ch-card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
                <p style={{ margin: 0 }}>لا يوجد محتوى منشور في هذه الحلقة بعد.</p>
              </section>
            ) : (
              hub.posts.map((post) => {
                const isAudio = Boolean(post.attachmentMime?.startsWith('audio/'))
                const isImage = Boolean(post.attachmentMime?.startsWith('image/'))
                return (
                  <article className={`ch-post-card${post.isPinned ? ' is-pinned' : ''}`} key={post.id}>
                    <div className="ch-post-head">
                      <div className="ch-meta-pills">
                        <span className="ch-pill is-gold">{POST_KIND_LABEL[post.kind] ?? post.kind}</span>
                        {post.isPinned && <span className="ch-pill"><Pin size={13} /> مثبّت</span>}
                        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                          {post.authorName} ({ROLE_LABEL[post.authorRole] ?? post.authorRole}) · {formatWhen(post.createdAt)}
                        </span>
                      </div>
                      {hub.canModerate && (
                        <button type="button" className="ch-btn ch-btn-sm ch-btn-danger" onClick={() => void removePost(post.id)} aria-label="حذف المنشور">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    <h3 className="ch-post-title">{post.title}</h3>
                    {post.body && <p className="ch-post-body">{post.body}</p>}

                    {post.linkUrl && (
                      <a className="ch-btn ch-btn-sm ch-btn-ghost" href={post.linkUrl} target="_blank" rel="noopener noreferrer" style={{ justifySelf: 'start' }}>
                        <ExternalLink size={15} /> فتح الرابط المرفق
                      </a>
                    )}

                    {post.hasAttachment && (
                      <div className="ch-att-box">
                        <div style={{ display: 'grid', gap: 6, flex: 1 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13.5 }}>
                            <FileText size={16} /> {post.attachmentName} {post.attachmentSize ? `(${formatBytes(post.attachmentSize)})` : ''}
                          </span>
                          {isAudio && <audio controls preload="none" src={circleHubApi.postFileUrl(circleId, post.id)} style={{ width: '100%' }} />}
                          {isImage && (
                            <img
                              src={circleHubApi.postFileUrl(circleId, post.id)}
                              alt={post.attachmentName ?? post.title}
                              style={{ maxWidth: '100%', maxHeight: 320, borderRadius: 10, objectFit: 'contain' }}
                            />
                          )}
                        </div>
                        <a className="ch-btn ch-btn-sm ch-btn-primary" href={circleHubApi.postFileUrl(circleId, post.id, true)}>
                          <Download size={15} /> تحميل
                        </a>
                      </div>
                    )}
                  </article>
                )
              })
            )}
          </div>
        )}

        {tab === 'chat' && (
          <section className="ch-chat-shell">
            <div className="ch-chat-bar">
              <div>
                <strong>شات الحلقة</strong>
                <small style={{ display: 'block', color: 'var(--muted)' }}>
                  {hub.chatLocked ? 'الشات مقفول مؤقتًا (القراءة متاحة للجميع، والكتابة للمعلم والإشراف فقط).' : 'متاح للتواصل بين المعلم والطلاب داخل الحلقة.'}
                </small>
              </div>
              {hub.canModerate && (
                <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" disabled={lockingChat} onClick={() => void toggleChatLock()}>
                  {hub.chatLocked ? <><Unlock size={15} /> فتح الشات للطلاب</> : <><Lock size={15} /> قفل الشات مؤقتًا</>}
                </button>
              )}
            </div>

            <div className="ch-chat-log" role="log" aria-live="polite">
              {hub.messages.length === 0 ? (
                <p style={{ margin: 'auto', color: 'var(--muted)' }}>لا توجد رسائل بعد. ابدأ التحية مع أعضاء الحلقة!</p>
              ) : (
                hub.messages.map((msg) => {
                  const isStaff = msg.authorRole === 'admin' || msg.authorRole === 'supervisor' || msg.authorRole === 'teacher'
                  return (
                    <div key={msg.id} className={`ch-msg${isStaff ? ' is-staff' : ''}${msg.isPinned ? ' is-pinned' : ''}`}>
                      <div className="ch-msg-meta">
                        <span>
                          <strong>{msg.authorName}</strong>{' '}
                          <span className="ch-pill" style={{ padding: '1px 7px', fontSize: 11 }}>{ROLE_LABEL[msg.authorRole] ?? msg.authorRole}</span>
                          {msg.isPinned && <span style={{ marginInlineStart: 6 }}>📌</span>}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <small>{formatWhen(msg.createdAt)}</small>
                          {hub.canModerate && (
                            <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" style={{ minHeight: 26, padding: '2px 6px' }} onClick={() => void pinMessage(msg)} title="تثبيت">
                              <Pin size={12} />
                            </button>
                          )}
                          {hub.canModerate && (
                            <button type="button" className="ch-btn ch-btn-sm ch-btn-danger" style={{ minHeight: 26, padding: '2px 6px' }} onClick={() => void deleteMessage(msg.id)} title="حذف">
                              <Trash2 size={12} />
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
              <form className="ch-chat-composer" onSubmit={(e) => void sendMessage(e)}>
                <input
                  className="ch-input"
                  maxLength={2000}
                  placeholder="اكتب رسالتك في شات الحلقة…"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button type="submit" className="ch-btn ch-btn-primary" disabled={sendingChat || !chatText.trim()}>
                  <Send size={16} /> إرسال
                </button>
              </form>
            ) : (
              <div className="ch-chat-composer" style={{ justifyContent: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                <Lock size={15} /> شات الحلقة مقفول مؤقتًا من المعلم أو الإشراف.
              </div>
            )}
          </section>
        )}

        {tab === 'requests' && hub.canApproveRequests && (
          <CircleJoinRequestsPanel circleId={circleId} onChanged={() => void loadHub(true)} />
        )}

        {tab === 'invite' && hub.canModerate && (
          <section className="ch-card">
            <h2>رابط الدعوة والانضمام للحلقة</h2>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>
              شارك هذا الرابط مع الطلاب الجدد؛ عند فتحه يُنشئ الطالب حسابه ويرسل طلب انضمام يظهر لك وللمشرفين لقبوله بضغطة واحدة.
            </p>
            <div className="ch-invite-box">
              <code>{inviteUrl}</code>
              <button type="button" className="ch-btn ch-btn-sm ch-btn-primary" onClick={() => void copyInvite()}>
                {copied ? <><Check size={14} /> تم النسخ</> : <><Copy size={14} /> نسخ الرابط</>}
              </button>
              {waShareUrl && (
                <a className="ch-btn ch-btn-sm ch-btn-gold" href={waShareUrl} target="_blank" rel="noopener noreferrer">
                  <Share2 size={14} /> مشاركة عبر واتساب
                </a>
              )}
            </div>

            <div className="ch-req-actions">
              <button
                type="button"
                className="ch-btn ch-btn-sm ch-btn-ghost"
                disabled={savingInvite}
                onClick={() => void updateInvite({ inviteEnabled: !hub.inviteEnabled })}
              >
                {hub.inviteEnabled ? 'إيقاف قبول الطلبات عبر الرابط' : 'تفعيل رابط الدعوة'}
              </button>
              <button
                type="button"
                className="ch-btn ch-btn-sm ch-btn-danger"
                disabled={savingInvite}
                onClick={() => void updateInvite({ regenerateCode: true })}
              >
                <RefreshCw size={14} /> توليد رابط جديد (إلغاء القديم)
              </button>
            </div>

            <label className="form-field">
              <span>وصف الحلقة (يظهر للطلاب في صفحة الدعوة ومساحة الحلقة)</span>
              <textarea
                className="ch-textarea"
                maxLength={1500}
                placeholder="اكتب نبذة عن منهج الحلقة، مستوى الحفظ المطلوب، أو القواعد العامة…"
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
              />
            </label>
            <div>
              <button
                type="button"
                className="ch-btn ch-btn-primary ch-btn-sm"
                disabled={savingInvite}
                onClick={() => void updateInvite({ description: descDraft })}
              >
                حفظ وصف الحلقة
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
