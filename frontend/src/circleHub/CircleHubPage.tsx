import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft, ArrowRight, BookOpen, Check, Copy, Download, ExternalLink, FileText,
  Link2, Lock, MessageSquare, Paperclip, Pin, Plus, RefreshCw, Send, Share2, Trash2, Unlock,
  UserCheck, Video, X,
} from 'lucide-react'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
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

function formatBytes(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatWhen(iso: string, isEn: boolean): string {
  try {
    return new Date(iso).toLocaleString(isEn ? 'en-US' : 'ar-EG', { dateStyle: 'short', timeStyle: 'short' })
  } catch {
    return iso
  }
}

export default function CircleHubPage({ circleId }: { circleId: string }) {
  const { dir, isEn, tr } = useLocale()
  const [hub, setHub] = useState<CircleHubSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'content' | 'chat' | 'requests' | 'invite'>('content')
  const [copied, setCopied] = useState(false)
  const [openingLive, setOpeningLive] = useState(false)

  // Post composer state (staff/teacher only)
  const [composerOpen, setComposerOpen] = useState(false)
  const [postFilter, setPostFilter] = useState<'all' | CirclePostKind>('all')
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

  const BackIcon = isEn ? ArrowLeft : ArrowRight

  const postKindLabel = (kind: CirclePostKind) => {
    switch (kind) {
      case 'announcement': return tr('إعلان', 'Announcement')
      case 'lesson': return tr('درس / مقرر', 'Lesson / Curriculum')
      case 'assignment': return tr('واجب', 'Assignment')
      case 'resource': return tr('ملف / مرجع', 'Resource / File')
    }
  }

  const roleLabel = (role: string) => {
    switch (role) {
      case 'admin': return tr('الإدارة', 'Admin')
      case 'supervisor': return tr('الإشراف', 'Supervisor')
      case 'teacher': return tr('المعلم', 'Teacher')
      case 'student': return tr('طالب', 'Student')
      case 'guardian': return tr('ولي أمر', 'Guardian')
      default: return role
    }
  }

  const loadHub = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError(null)
    try {
      const data = await circleHubApi.getHub(circleId)
      setHub(data)
      setDescDraft(data.description ?? '')
      document.title = tr(`${data.circleName} — مساحة الحلقة`, `${data.circleName} — Circle Hub`)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : tr('تعذّر فتح مساحة الحلقة.', 'Unable to open Circle Hub.'))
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
      setError(e instanceof Error && e.message ? e.message : tr('تعذّر فتح غرفة الحلقة المباشرة.', 'Could not open the live classroom.'))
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
      setComposerOpen(false)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : tr('تعذّر نشر المحتوى.', 'Could not publish content.'))
    } finally {
      setPosting(false)
    }
  }

  const removePost = async (postId: string) => {
    try {
      await circleHubApi.deletePost(circleId, postId)
      setHub((prev) => (prev ? { ...prev, posts: prev.posts.filter((p) => p.id !== postId) } : prev))
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('تعذّر حذف المنشور.', 'Could not delete post.'))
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
      setError(e instanceof Error ? e.message : tr('تعذّر إرسال الرسالة.', 'Could not send message.'))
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
      setError(e instanceof Error ? e.message : tr('تعذّر تغيير حالة الشات.', 'Could not toggle chat lock.'))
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
      setError(e instanceof Error ? e.message : tr('تعذّر حفظ إعدادات الدعوة.', 'Could not save invite settings.'))
    } finally {
      setSavingInvite(false)
    }
  }

  if (loading) {
    return (
      <div className="ch-page ch-center-wrap" dir={dir}>
        <p role="status" style={{ color: 'var(--muted)' }}>{tr('جارٍ فتح مساحة الحلقة…', 'Opening Circle Hub…')}</p>
      </div>
    )
  }

  if (!hub) {
    return (
      <div className="ch-page ch-center-wrap" dir={dir}>
        <section className="ch-join-card">
          <div className="ch-status-banner is-bad" role="alert">
            <strong>{tr('تعذّر الوصول لمساحة الحلقة', 'Unable to access Circle Hub')}</strong>
            <span>{error || tr('تأكد أنك مسجل الدخول ومنضم لهذه الحلقة.', 'Make sure you are signed in and enrolled in this circle.')}</span>
          </div>
          <a className="ch-btn ch-btn-primary" href="/portal">{tr('العودة إلى البوابة', 'Back to Portal')}</a>
        </section>
      </div>
    )
  }

  const inviteUrl = hub.inviteCode ? buildInviteUrl(hub.inviteCode) : ''
  const waShareUrl = inviteUrl
    ? `https://wa.me/?text=${encodeURIComponent(
      tr(
        `يسرّنا دعوتك للانضمام إلى حلقة "${hub.circleName}" في دار الإمام حفص للقرآن والتجويد:\n${inviteUrl}`,
        `You are invited to join the "${hub.circleName}" Quran circle at Dar Al-Imam Hafs Academy:\n${inviteUrl}`,
      ),
    )}`
    : ''

  return (
    <div className="ch-page" dir={dir}>
      <header className="ch-hub-top">
        <div className="ch-hub-top-inner">
          <div className="ch-hub-title">
            <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" onClick={() => (window.history.length > 1 ? window.history.back() : window.location.assign('/portal'))}>
              <BackIcon size={16} /> {tr('عودة', 'Back')}
            </button>
            <div>
              <h1>{hub.circleName}</h1>
              <small>
                {hub.teacherName ? `${tr('أ.', 'T.')} ${hub.teacherName}` : tr('بدون معلم', 'Unassigned teacher')}
                {hub.scheduleText ? ` · ${hub.scheduleText}` : ''}
                {` · ${hub.activeStudentCount} ${tr('طالب نشط', 'active students')}`}
              </small>
            </div>
          </div>

          <div className="ch-hub-tools">
            {(hub.liveRoomCode || hub.canModerate) && (
              <button type="button" className="ch-btn ch-btn-sm ch-btn-primary" disabled={openingLive} onClick={() => void joinOrOpenLive()}>
                <Video size={16} /> {hub.liveRoomCode ? tr('دخول الحصة المباشرة الآن', 'Join Live Session Now') : tr('فتح غرفة الحصة المباشرة', 'Open Live Classroom')}
              </button>
            )}
            {hub.inviteCode && (
              <button type="button" className="ch-btn ch-btn-sm ch-btn-gold" onClick={() => void copyInvite()}>
                {copied ? <><Check size={15} /> {tr('تم النسخ', 'Copied')}</> : <><Copy size={15} /> {tr('نسخ رابط الدعوة', 'Copy Invite Link')}</>}
              </button>
            )}
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="ch-hub-main">
        {hub.description && <p className="ch-desc-box">{hub.description}</p>}
        {error && <div className="ch-status-banner is-bad" role="alert"><strong>{error}</strong></div>}

        <nav className="ch-tabs" role="tablist" aria-label={tr('أقسام مساحة الحلقة', 'Circle Hub sections')}>
          <button type="button" role="tab" aria-selected={tab === 'content'} className={`ch-tab ${tab === 'content' ? 'is-active' : ''}`} onClick={() => setTab('content')}>
            <BookOpen size={17} /> {tr('المحتوى والملفات', 'Content & Files')} ({hub.posts.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'chat'} className={`ch-tab ${tab === 'chat' ? 'is-active' : ''}`} onClick={() => setTab('chat')}>
            <MessageSquare size={17} /> {tr('شات الحلقة', 'Circle Chat')} ({hub.messages.length})
            {hub.chatLocked && <Lock size={14} />}
          </button>
          {hub.canApproveRequests && (
            <button type="button" role="tab" aria-selected={tab === 'requests'} className={`ch-tab ${tab === 'requests' ? 'is-active' : ''}`} onClick={() => setTab('requests')}>
              <UserCheck size={17} /> {tr('طلبات الانضمام', 'Join Requests')}
              {hub.pendingRequestCount > 0 && <span className="ch-badge-count">{hub.pendingRequestCount}</span>}
            </button>
          )}
          {hub.canModerate && (
            <button type="button" role="tab" aria-selected={tab === 'invite'} className={`ch-tab ${tab === 'invite' ? 'is-active' : ''}`} onClick={() => setTab('invite')}>
              <Link2 size={17} /> {tr('رابط الدعوة والإعدادات', 'Invite & Settings')}
            </button>
          )}
        </nav>

        {tab === 'content' && (
          <div className="ch-posts-list">
            {hub.canModerate && (
              <section className="ch-card ch-composer-card">
                <div className="ch-post-head">
                  <h2>{tr('نشر محتوى للحلقة', 'Publish to Circle')}</h2>
                  <button
                    type="button"
                    className={`ch-btn ch-btn-sm ${composerOpen ? 'ch-btn-ghost' : 'ch-btn-primary'}`}
                    onClick={() => setComposerOpen((v) => !v)}
                  >
                    {composerOpen ? <><X size={15} /> {tr('إغلاق', 'Close')}</> : <><Plus size={15} /> {tr('منشور جديد', 'New Post')}</>}
                  </button>
                </div>
                {composerOpen && (
                <form className="ch-post-form" onSubmit={(e) => void submitPost(e)}>
                  <div className="ch-post-grid">
                    <select className="ch-select" value={postKind} onChange={(e) => setPostKind(e.target.value as CirclePostKind)}>
                      <option value="lesson">{tr('درس / مقرر', 'Lesson / Curriculum')}</option>
                      <option value="announcement">{tr('إعلان', 'Announcement')}</option>
                      <option value="assignment">{tr('واجب', 'Assignment')}</option>
                      <option value="resource">{tr('ملف / مرجع', 'Resource / File')}</option>
                    </select>
                    <input
                      className="ch-input"
                      required
                      minLength={2}
                      maxLength={200}
                      placeholder={tr('عنوان المنشور (مثال: مقرر حفظ الأسبوع الثاني — سورة آل عمران)', 'Post title (e.g., Week 2 Memorization — Surah Aal-Imran)')}
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                    />
                  </div>
                  <textarea
                    className="ch-textarea"
                    maxLength={6000}
                    placeholder={tr('التفاصيل، التعليمات، أو نص الواجب…', 'Details, instructions, or assignment notes…')}
                    value={postBody}
                    onChange={(e) => setPostBody(e.target.value)}
                  />
                  <div className="ch-post-grid">
                    <label className="ch-btn ch-btn-ghost ch-btn-sm" style={{ justifyContent: 'flex-start' }}>
                      <Paperclip size={15} />
                      <span>{postFile ? postFile.name : tr('إرفاق ملف (PDF / صورة / صوت)', 'Attach file (PDF / Image / Audio)')}</span>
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
                      placeholder={tr('رابط خارجي اختياري (https://...)', 'Optional external link (https://...)')}
                      value={postLink}
                      onChange={(e) => setPostLink(e.target.value)}
                    />
                  </div>
                  <div className="ch-post-head">
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13.5 }}>
                      <input type="checkbox" checked={postPinned} onChange={(e) => setPostPinned(e.target.checked)} />
                      <span>{tr('تثبيت في أعلى المحتوى', 'Pin to top')}</span>
                    </label>
                    <button type="submit" className="ch-btn ch-btn-primary ch-btn-sm" disabled={posting || !postTitle.trim()}>
                      {posting ? <RefreshCw className="spin" size={15} /> : <Send size={15} />} {tr('نشر للحلقة', 'Publish to Circle')}
                    </button>
                  </div>
                </form>
                )}
              </section>
            )}

            {hub.posts.length > 1 && (
              <div className="ch-filter-chips" role="group" aria-label={tr('تصفية المحتوى', 'Filter content')}>
                {(['all', 'lesson', 'assignment', 'announcement', 'resource'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`ch-chip${postFilter === k ? ' is-active' : ''}`}
                    onClick={() => setPostFilter(k)}
                  >
                    {k === 'all' ? tr(`الكل (${hub.posts.length})`, `All (${hub.posts.length})`) : postKindLabel(k)}
                  </button>
                ))}
              </div>
            )}

            {hub.posts.filter((p) => postFilter === 'all' || p.kind === postFilter).length === 0 ? (
              <section className="ch-card" style={{ textAlign: 'center', color: 'var(--muted)' }}>
                <p style={{ margin: 0 }}>{tr('لا يوجد محتوى مطابق في هذه الحلقة بعد.', 'No matching content posted in this circle yet.')}</p>
              </section>
            ) : (
              hub.posts.filter((p) => postFilter === 'all' || p.kind === postFilter).map((post) => {
                const isAudio = Boolean(post.attachmentMime?.startsWith('audio/'))
                const isImage = Boolean(post.attachmentMime?.startsWith('image/'))
                return (
                  <article className={`ch-post-card${post.isPinned ? ' is-pinned' : ''}`} key={post.id}>
                    <div className="ch-post-head">
                      <div className="ch-meta-pills">
                        <span className="ch-pill is-gold">{postKindLabel(post.kind)}</span>
                        {post.isPinned && <span className="ch-pill"><Pin size={13} /> {tr('مثبّت', 'Pinned')}</span>}
                        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                          {post.authorName} ({roleLabel(post.authorRole)}) · {formatWhen(post.createdAt, isEn)}
                        </span>
                      </div>
                      {hub.canModerate && (
                        <button type="button" className="ch-btn ch-btn-sm ch-btn-danger" onClick={() => void removePost(post.id)} aria-label={tr('حذف المنشور', 'Delete post')}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    <h3 className="ch-post-title">{post.title}</h3>
                    {post.body && <p className="ch-post-body">{post.body}</p>}

                    {post.linkUrl && (
                      <a className="ch-btn ch-btn-sm ch-btn-ghost" href={post.linkUrl} target="_blank" rel="noopener noreferrer" style={{ justifySelf: 'start' }}>
                        <ExternalLink size={15} /> {tr('فتح الرابط المرفق', 'Open Attached Link')}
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
                          <Download size={15} /> {tr('تحميل', 'Download')}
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
                <strong>{tr('شات الحلقة', 'Circle Chat')}</strong>
                <small style={{ display: 'block', color: 'var(--muted)' }}>
                  {hub.chatLocked
                    ? tr('الشات مقفول مؤقتًا (القراءة متاحة للجميع، والكتابة للمعلم والإشراف فقط).', 'Chat is temporarily locked (everyone can read; only teachers & supervisors can post).')
                    : tr('متاح للتواصل بين المعلم والطلاب داخل الحلقة.', 'Open for communication between teachers and students in this circle.')}
                </small>
              </div>
              {hub.canModerate && (
                <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" disabled={lockingChat} onClick={() => void toggleChatLock()}>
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
                            <button type="button" className="ch-btn ch-btn-sm ch-btn-ghost" style={{ minHeight: 32, padding: '4px 8px' }} onClick={() => void pinMessage(msg)} title={tr('تثبيت', 'Pin')}>
                              <Pin size={13} />
                            </button>
                          )}
                          {hub.canModerate && (
                            <button type="button" className="ch-btn ch-btn-sm ch-btn-danger" style={{ minHeight: 32, padding: '4px 8px' }} onClick={() => void deleteMessage(msg.id)} title={tr('حذف', 'Delete')}>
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
              <form className="ch-chat-composer" onSubmit={(e) => void sendMessage(e)}>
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
        )}

        {tab === 'requests' && hub.canApproveRequests && (
          <CircleJoinRequestsPanel circleId={circleId} onChanged={() => void loadHub(true)} />
        )}

        {tab === 'invite' && hub.canModerate && (
          <section className="ch-card">
            <h2>{tr('رابط الدعوة والانضمام للحلقة', 'Circle Invite Link & Settings')}</h2>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>
              {tr(
                'شارك هذا الرابط مع الطلاب الجدد؛ عند فتحه يُنشئ الطالب حسابه ويرسل طلب انضمام يظهر لك وللمشرفين لقبوله بضغطة واحدة.',
                'Share this link with new students. Opening it lets them register and send a join request for one-click approval.',
              )}
            </p>
            <div className="ch-invite-box">
              <code>{inviteUrl}</code>
              <button type="button" className="ch-btn ch-btn-sm ch-btn-primary" onClick={() => void copyInvite()}>
                {copied ? <><Check size={14} /> {tr('تم النسخ', 'Copied')}</> : <><Copy size={14} /> {tr('نسخ الرابط', 'Copy Link')}</>}
              </button>
              {waShareUrl && (
                <a className="ch-btn ch-btn-sm ch-btn-gold" href={waShareUrl} target="_blank" rel="noopener noreferrer">
                  <Share2 size={14} /> {tr('مشاركة عبر واتساب', 'Share on WhatsApp')}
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
                {hub.inviteEnabled ? tr('إيقاف قبول الطلبات عبر الرابط', 'Pause Invite Link') : tr('تفعيل رابط الدعوة', 'Enable Invite Link')}
              </button>
              <button
                type="button"
                className="ch-btn ch-btn-sm ch-btn-danger"
                disabled={savingInvite}
                onClick={() => void updateInvite({ regenerateCode: true })}
              >
                <RefreshCw size={14} /> {tr('توليد رابط جديد (إلغاء القديم)', 'Regenerate Link (Revoke Old)')}
              </button>
            </div>

            <label className="form-field">
              <span>{tr('وصف الحلقة (يظهر للطلاب في صفحة الدعوة ومساحة الحلقة)', 'Circle Description (visible on the invite page & hub)')}</span>
              <textarea
                className="ch-textarea"
                maxLength={1500}
                placeholder={tr('اكتب نبذة عن منهج الحلقة، مستوى الحفظ المطلوب، أو القواعد العامة…', 'Describe the curriculum, level requirements, or general guidelines…')}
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
                {tr('حفظ وصف الحلقة', 'Save Description')}
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
