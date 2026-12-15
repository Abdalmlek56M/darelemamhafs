import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, Download, Film, Headphones, MonitorPlay, Play, RefreshCw, Search, Trash2, Video } from 'lucide-react'
import Modal from '../../components/common/Modal'
import Empty from '../../components/common/EmptyState'
import { meetApi } from '../meetApi'
import { cairoDateTime } from '../format'
import type { LiveKitRecordingDetail, LiveKitRecordingFile, LiveKitRecordingItem, MeetSession } from '../types'

type Props = { canView: boolean; canDelete?: boolean }

const statusLabels: Record<string, string> = {
  recording: 'قيد التسجيل الآن',
  stopped: 'بانتظار الدمج',
  merging: 'جارٍ الدمج والمعالجة',
  ready: 'جاهز للتشغيل والتحميل',
  failed: 'فشل التسجيل',
  expired: 'منتهي الصلاحية',
  live: 'جارية الآن',
  finalizing: 'قيد المعالجة',
  uploading: 'جارٍ الرفع',
  partial: 'جزئية',
}

const modeLabels: Record<string, string> = {
  voice: 'صوت فقط',
  voice_screen: 'صوت وشاشة',
}

function statusClass(status: string) {
  if (status === 'ready') return 'status-pill status-active'
  if (status === 'failed' || status === 'expired') return 'status-pill status-archived'
  if (status === 'recording') return 'status-pill meet-rec-live-pill'
  return 'status-pill pay-partial'
}

function durationLabel(seconds: number | null) {
  if (!seconds || seconds <= 0) return '—'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

function sizeLabel(bytes: number | null) {
  if (!bytes || bytes <= 0) return '—'
  const mb = bytes / (1024 * 1024)
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`
}

function retentionLabel(iso: string | null) {
  if (!iso) return null
  const ms = Date.parse(iso) - Date.now()
  if (Number.isNaN(ms)) return null
  const days = Math.ceil(ms / 86_400_000)
  if (days <= 0) return 'قريب الحذف التلقائي'
  return `متاح لمدة ${days} يوم`
}

/** Lists LiveKit room recordings (and any archived Meet sessions) with inline playback and 1-click download. */
export default function RecordingsPanel({ canView, canDelete = false }: Props) {
  const [recordings, setRecordings] = useState<LiveKitRecordingItem[]>([])
  const [legacySessions, setLegacySessions] = useState<MeetSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [detail, setDetail] = useState<LiveKitRecordingDetail | null>(null)
  const [activeFile, setActiveFile] = useState<LiveKitRecordingFile | null>(null)
  const [playingLegacy, setPlayingLegacy] = useState<MeetSession | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<LiveKitRecordingItem | null>(null)
  const [deleteReason, setDeleteReason] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [search, setSearch] = useState('')
  const [circleFilter, setCircleFilter] = useState('all')

  const circleOptions = useMemo(() => {
    const names = new Set<string>()
    for (const r of recordings) {
      if (r.circleName) names.add(r.circleName)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'ar'))
  }, [recordings])

  const filteredRecordings = useMemo(() => {
    const q = search.trim().toLowerCase()
    return recordings.filter((item) => {
      if (circleFilter !== 'all' && (item.circleName ?? '') !== circleFilter) return false
      if (!q) return true
      return (
        (item.title ?? '').toLowerCase().includes(q)
        || (item.circleName ?? '').toLowerCase().includes(q)
      )
    })
  }, [recordings, circleFilter, search])

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const [lk, legacy] = await Promise.allSettled([meetApi.recordings(50), meetApi.sessions()])
      if (lk.status === 'fulfilled') {
        setRecordings(lk.value.recordings)
      } else if (!silent) {
        throw lk.reason
      }
      if (legacy.status === 'fulfilled') setLegacySessions(legacy.value.sessions)
    } catch (exception) {
      if (!silent) setError(exception instanceof Error ? exception.message : 'تعذّر تحميل التسجيلات.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const hasPendingRecordings = recordings.some(
    (r) => r.status === 'recording' || r.status === 'stopped' || r.status === 'merging',
  )

  useEffect(() => {
    if (!hasPendingRecordings) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true)
    }, 8000)
    return () => window.clearInterval(id)
  }, [hasPendingRecordings, load])

  const openRecording = async (item: LiveKitRecordingItem, autoDownload = false) => {
    setOpeningId(item.id)
    setError(null)
    try {
      const loaded = await meetApi.recordingDetail(item.id)
      const streamable = loaded.files.filter((f) => Boolean(f.stream))
      if (autoDownload && streamable.length === 1 && streamable[0].stream) {
        window.location.assign(`${streamable[0].stream}?download=true`)
        return
      }
      setDetail(loaded)
      setActiveFile(streamable[0] ?? loaded.files[0] ?? null)
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : 'تعذّر فتح ملفات التسجيل.')
    } finally {
      setOpeningId(null)
    }
  }

  const submitDelete = async () => {
    if (!deleteTarget) return
    const reason = deleteReason.trim()
    if (reason.length < 3) {
      setError('اكتب سبب الحذف (3 أحرف على الأقل).')
      return
    }
    setDeleting(true)
    setError(null)
    try {
      await meetApi.deleteRecording(deleteTarget.id, reason)
      setDeleteTarget(null)
      setDeleteReason('')
      await load()
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : 'تعذّر حذف التسجيل.')
    } finally {
      setDeleting(false)
    }
  }

  if (!canView) {
    return (
      <section className="panel glass meet-events-panel">
        <Empty
          icon={<Video size={24} />}
          title="لا تملك صلاحية المشاهدة"
          text="صلاحية meet.media.view مطلوبة لمشاهدة تسجيلات الحلقات وتحميلها."
        />
      </section>
    )
  }

  const hasAny = recordings.length > 0 || legacySessions.length > 0

  return (
    <section className="panel glass meet-events-panel">
      <div className="meet-filters">
        <div className="toolbar-copy">
          <h2 style={{ fontSize: 15, margin: 0 }}>تسجيلات الحلقات المباشرة</h2>
          <p style={{ margin: 0 }}>
            استماع مباشر وتحميل فوري لتسجيلات غرف الدار — تُحفظ مؤقتًا على الخادم لمدة 30 يومًا مع إمكانية التحميل في أي وقت.
          </p>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="secondary-button" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={15} /> تحديث
          </button>
        </div>
      </div>

      {error && <p className="meet-page-error" role="alert">{error}</p>}

      {loading && !hasAny && <p className="meet-muted">جارٍ تحميل التسجيلات…</p>}

      {!loading && !hasAny && (
        <Empty
          icon={<Film size={24} />}
          title="لا توجد تسجيلات بعد"
          text="عند تشغيل التسجيل داخل غرفة الحصة سيظهر التسجيل هنا جاهزًا للاستماع والتحميل."
        />
      )}

      {recordings.length > 0 && (
        <div className="student-filters" style={{ margin: '0 0 12px', padding: '8px 12px' }}>
          <label className="search-field">
            <Search size={15} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بعنوان التسجيل أو الحلقة…"
            />
          </label>
          {circleOptions.length > 1 && (
            <select
              aria-label="تصفية حسب الحلقة"
              value={circleFilter}
              onChange={(e) => setCircleFilter(e.target.value)}
              style={{ minWidth: 160 }}
            >
              <option value="all">كل الحلقات</option>
              {circleOptions.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          )}
        </div>
      )}

      {recordings.length > 0 && filteredRecordings.length === 0 && (
        <Empty
          icon={<Search size={22} />}
          title="لا توجد تسجيلات مطابقة"
          text="جرّب مسح البحث أو اختيار حلقة أخرى."
        />
      )}

      {filteredRecordings.length > 0 && (
        <div className="meet-sessions">
          {filteredRecordings.map((item) => {
            const ret = retentionLabel(item.retentionUntil)
            const ready = item.status === 'ready' && item.fileCount > 0
            const busy = openingId === item.id
            const isScreen = item.mode === 'voice_screen'
            return (
              <article key={item.id} className="meet-session-card">
                <div className={`meet-session-poster meet-lk-thumb ${isScreen ? 'is-screen' : 'is-audio'}`}>
                  {isScreen ? <MonitorPlay size={24} /> : <Headphones size={24} />}
                  <span>{modeLabels[item.mode] ?? item.mode}</span>
                </div>
                <div className="meet-session-body">
                  <strong>{item.title || 'تسجيل حصة بدون عنوان'}</strong>
                  <span className="meet-muted">
                    {item.circleName ?? 'بدون حلقة'} · {cairoDateTime(item.startedAt)}
                  </span>
                  <span className="meet-session-meta">
                    <span className={statusClass(item.status)}>{statusLabels[item.status] ?? item.status}</span>
                    <span className="meet-muted">المدة {durationLabel(item.durationSeconds)}</span>
                    <span className="meet-muted">{sizeLabel(item.totalBytes)}</span>
                    {item.fileCount > 0 && <span className="meet-muted">{item.fileCount} ملف</span>}
                    {ret && (
                      <span className="meet-muted meet-retention-chip">
                        <CalendarClock size={12} /> {ret}
                      </span>
                    )}
                  </span>
                  {item.error && <span className="meet-status-error" style={{ fontSize: 12 }}>{item.error}</span>}
                </div>
                <div className="meet-session-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={!ready || busy}
                    onClick={() => void openRecording(item, false)}
                  >
                    <Play size={15} /> {busy ? 'جارٍ الفتح…' : 'تشغيل'}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={!ready || busy}
                    onClick={() => void openRecording(item, true)}
                    title="تحميل ملف التسجيل مباشرة"
                  >
                    <Download size={15} /> تحميل
                  </button>
                  {canDelete && item.status !== 'recording' && (
                    <button
                      type="button"
                      className="secondary-button meet-delete-btn"
                      onClick={() => { setDeleteTarget(item); setDeleteReason('') }}
                      title="حذف التسجيل"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {legacySessions.length > 0 && (
        <div className="meet-legacy-group">
          <h3 className="meet-subhead">تسجيلات Google Meet السابقة</h3>
          <div className="meet-sessions">
            {legacySessions.map((session) => (
              <article key={session.id} className="meet-session-card">
                <div className="meet-session-poster">
                  {session.posterUrl
                    ? <img src={session.posterUrl} alt="" loading="lazy" />
                    : <Film size={22} />}
                </div>
                <div className="meet-session-body">
                  <strong>{session.summary ?? 'تسجيل بدون عنوان'}</strong>
                  <span className="meet-muted">
                    {session.circleName ?? 'بدون حلقة'} · {cairoDateTime(session.startedAt)}
                  </span>
                  <span className="meet-session-meta">
                    <span className={statusClass(session.status)}>{statusLabels[session.status] ?? session.status}</span>
                    <span className="meet-muted">المدة {durationLabel(session.durationSeconds)}</span>
                    <span className="meet-muted">{sizeLabel(session.sizeBytes)}</span>
                  </span>
                </div>
                <div className="meet-session-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={!session.streamUrl}
                    onClick={() => setPlayingLegacy(session)}
                  >
                    <Play size={15} /> تشغيل
                  </button>
                  {session.streamUrl && (
                    <a className="secondary-button" href={`${session.streamUrl}?download=true`}>
                      <Download size={15} /> تحميل
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {detail && (
        <Modal
          title={detail.recording.title || 'تسجيل الحصة'}
          subtitle={`${detail.recording.circleName ?? 'بدون حلقة'} · ${cairoDateTime(detail.recording.startedAt)}`}
          wide
          close={() => { setDetail(null); setActiveFile(null) }}
        >
          <div className="meet-recording-modal">
            {detail.files.length > 1 && (
              <div className="meet-file-tabs" role="tablist" aria-label="ملفات التسجيل">
                {detail.files.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    role="tab"
                    aria-selected={activeFile?.id === file.id}
                    className={`meet-tab${activeFile?.id === file.id ? ' is-active' : ''}`}
                    onClick={() => setActiveFile(file)}
                  >
                    {file.kind === 'screen' ? <MonitorPlay size={15} /> : <Headphones size={15} />}
                    {file.label || (file.kind === 'screen' ? 'مشاركة الشاشة' : 'الصوت المدمج')}
                    <span className="meet-muted">({sizeLabel(file.sizeBytes)})</span>
                  </button>
                ))}
              </div>
            )}

            {activeFile?.stream ? (
              <div className="meet-player-box">
                {activeFile.kind === 'screen' ? (
                  <video
                    key={activeFile.id}
                    className="meet-player"
                    src={activeFile.stream}
                    controls
                    autoPlay
                    playsInline
                  />
                ) : (
                  <div className="meet-audio-stage">
                    <div className="meet-audio-icon"><Headphones size={34} /></div>
                    <strong>{activeFile.label || 'الصوت المدمج للحصة'}</strong>
                    <span className="meet-muted">
                      المدة {durationLabel(activeFile.durationSeconds ?? detail.recording.durationSeconds)} · {sizeLabel(activeFile.sizeBytes)}
                    </span>
                    <audio
                      key={activeFile.id}
                      className="meet-audio-player"
                      src={activeFile.stream}
                      controls
                      autoPlay
                    />
                  </div>
                )}

                <div className="meet-player-bar">
                  <span className="meet-muted">
                    {activeFile.label} · {sizeLabel(activeFile.sizeBytes)}
                  </span>
                  <a className="primary-button" href={`${activeFile.stream}?download=true`}>
                    <Download size={15} /> تحميل الملف
                  </a>
                </div>
              </div>
            ) : (
              <p className="meet-muted">الملف غير متاح للتشغيل المباشر حاليًا.</p>
            )}
          </div>
        </Modal>
      )}

      {playingLegacy && playingLegacy.streamUrl && (
        <Modal
          title={playingLegacy.summary ?? 'تسجيل الحصة'}
          subtitle={`${playingLegacy.circleName ?? 'بدون حلقة'} · ${cairoDateTime(playingLegacy.startedAt)}`}
          wide
          close={() => setPlayingLegacy(null)}
        >
          <video
            className="meet-player"
            src={playingLegacy.streamUrl}
            poster={playingLegacy.posterUrl ?? undefined}
            controls
            autoPlay
            playsInline
          />
        </Modal>
      )}

      {deleteTarget && (
        <Modal
          title="حذف التسجيل نهائيًا"
          subtitle={deleteTarget.title || deleteTarget.circleName || undefined}
          close={() => !deleting && setDeleteTarget(null)}
        >
          <div className="meet-delete-dialog">
            <p className="meet-dialog-warn">
              سيُخفى التسجيل فورًا وتُحذف ملفاته الصوتية والمرئية من الخادم. يُسجَّل سبب الحذف في سجل المراجعة.
            </p>
            <label className="field-label">
              <span>سبب الحذف (مطلوب)</span>
              <input
                type="text"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="مثال: تسجيل تجريبي أو تم حفظ نسخة خارجية"
                maxLength={300}
              />
            </label>
            <div className="meet-settings-actions">
              <button type="button" className="secondary-button" disabled={deleting} onClick={() => setDeleteTarget(null)}>
                إلغاء
              </button>
              <button
                type="button"
                className="primary-button meet-danger-solid"
                disabled={deleting || deleteReason.trim().length < 3}
                onClick={() => void submitDelete()}
              >
                <Trash2 size={15} /> {deleting ? 'جارٍ الحذف…' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
