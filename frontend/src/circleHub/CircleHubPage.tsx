import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft, ArrowRight, BookOpen, Check, Copy,
  Link2, Lock, MessageSquare, RefreshCw,
  UserCheck, Video,
} from 'lucide-react'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
import { roomApi } from '../room/roomApi'
import CircleJoinRequestsPanel from './CircleJoinRequestsPanel'
import CircleHubChatTab from './CircleHubChatTab'
import CircleHubInviteTab from './CircleHubInviteTab'
import CircleHubPostCard from './CircleHubPostCard'
import CircleHubPostComposer from './CircleHubPostComposer'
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
              <CircleHubPostComposer
                open={composerOpen}
                onToggleOpen={() => setComposerOpen((v) => !v)}
                postKind={postKind}
                setPostKind={setPostKind}
                postTitle={postTitle}
                setPostTitle={setPostTitle}
                postBody={postBody}
                setPostBody={setPostBody}
                postLink={postLink}
                setPostLink={setPostLink}
                postFile={postFile}
                setPostFile={setPostFile}
                postPinned={postPinned}
                setPostPinned={setPostPinned}
                posting={posting}
                onSubmit={(e) => void submitPost(e)}
              />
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
              hub.posts.filter((p) => postFilter === 'all' || p.kind === postFilter).map((post) => (
                <CircleHubPostCard
                  key={post.id}
                  circleId={circleId}
                  post={post}
                  canModerate={hub.canModerate}
                  postKindLabel={postKindLabel}
                  roleLabel={roleLabel}
                  formatWhen={formatWhen}
                  formatBytes={formatBytes}
                  onDelete={(id) => void removePost(id)}
                />
              ))
            )}
          </div>
        )}

        {tab === 'chat' && (
          <CircleHubChatTab
            hub={hub}
            chatText={chatText}
            setChatText={setChatText}
            sendingChat={sendingChat}
            lockingChat={lockingChat}
            chatEndRef={chatEndRef}
            roleLabel={roleLabel}
            formatWhen={formatWhen}
            onToggleLock={() => void toggleChatLock()}
            onPinMessage={(msg) => void pinMessage(msg)}
            onDeleteMessage={(id) => void deleteMessage(id)}
            onSendMessage={(e) => void sendMessage(e)}
          />
        )}

        {tab === 'requests' && hub.canApproveRequests && (
          <CircleJoinRequestsPanel circleId={circleId} onChanged={() => void loadHub(true)} />
        )}

        {tab === 'invite' && hub.canModerate && (
          <CircleHubInviteTab
            hub={hub}
            inviteUrl={inviteUrl}
            waShareUrl={waShareUrl}
            copied={copied}
            savingInvite={savingInvite}
            descDraft={descDraft}
            setDescDraft={setDescDraft}
            onCopyInvite={() => void copyInvite()}
            onUpdateInvite={(patch) => void updateInvite(patch)}
          />
        )}
      </main>
    </div>
  )
}
