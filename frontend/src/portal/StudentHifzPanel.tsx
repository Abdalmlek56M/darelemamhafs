import ReviewPassage from './ReviewPassage'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Award, BookMarked, Plus, Printer, Trash2, X } from 'lucide-react'
import { request } from '../services/apiClient'
import { useLocale } from '../i18n'
import './hifz.css'

export type HifzLogItem = {
  id: string
  logDate: string
  entryType: 'hifz' | 'murajaah' | 'tilawah' | 'tajweed' | string
  surahName: string
  ayahFrom: number | null
  ayahTo: number | null
  juzNumber: number | null
  grade: 'excellent' | 'very_good' | 'good' | 'needs_review' | string
  tajweedNotes: string | null
  circleId?: string | null
  circleName: string | null
  recordedBy: string | null
}

export type StudentCertificateItem = {
  id: string
  verificationCode: string
  title: string
  achievementDetail: string
  issuedOn: string
  circleName: string | null
}

type HifzResponse = {
  studentId: string
  summary: { totalLogs: number; excellentCount: number; distinctJuz: number; certificateCount: number }
  logs: HifzLogItem[]
  certificates: StudentCertificateItem[]
}

const TYPE_AR: Record<string, string> = { hifz: 'حفظ جديد', murajaah: 'مراجعة', tilawah: 'تلاوة', tajweed: 'تجويد' }
const TYPE_EN: Record<string, string> = { hifz: 'New Memorization', murajaah: 'Review', tilawah: 'Recitation', tajweed: 'Tajweed' }
const GRADE_AR: Record<string, string> = { excellent: 'ممتاز', very_good: 'جيد جدًا', good: 'جيد', needs_review: 'يحتاج مراجعة' }
const GRADE_EN: Record<string, string> = { excellent: 'Excellent', very_good: 'Very Good', good: 'Good', needs_review: 'Needs Review' }
const COMMON_SURAHS = [
  'الفاتحة', 'البقرة', 'آل عمران', 'النساء', 'المائدة', 'الأنعام', 'الأعراف', 'يوسف', 'الكهف', 'مريم', 'طه', 'يس', 'الرحمن', 'الواقعة', 'الملك', 'النبأ', 'النازعات', 'عبس', 'الأعلى', 'الضحى', 'الإخلاص',
]

type Props = {
  studentId: string
  studentName: string
  circleId?: string | null
  canWrite?: boolean
  canIssueCertificate?: boolean
  demo?: boolean
}

// Changing the learner or circle must also discard open forms, previews and outstanding responses.
export default function StudentHifzPanel(props: Props) {
  return <StudentRecord key={[props.studentId, props.circleId, props.demo].join('/')} {...props} />
}

function StudentRecord({
  studentId,
  studentName,
  circleId = null,
  canWrite = false,
  canIssueCertificate = false,
  demo = false,
}: Props) {
  const { isEn, tr } = useLocale()
  const typeLabel = (k: string) => (isEn ? TYPE_EN[k] : TYPE_AR[k]) ?? k
  const gradeLabel = (k: string) => (isEn ? GRADE_EN[k] : GRADE_AR[k]) ?? k
  const [data, setData] = useState<HifzResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showLogForm, setShowLogForm] = useState(false)
  const [showCertForm, setShowCertForm] = useState(false)
  const [previewCert, setPreviewCert] = useState<StudentCertificateItem | null>(null)
  const [saving, setSaving] = useState(false)

  // Log form fields
  const [entryType, setEntryType] = useState<'hifz' | 'murajaah' | 'tilawah' | 'tajweed'>('hifz')
  const [surahName, setSurahName] = useState('')
  const [ayahFrom, setAyahFrom] = useState('')
  const [ayahTo, setAyahTo] = useState('')
  const [juzNumber, setJuzNumber] = useState('')
  const [grade, setGrade] = useState('')
  const [tajweedNotes, setTajweedNotes] = useState('')

  // Certificate form fields
  const [certTitle, setCertTitle] = useState('شهادة إتقان وإتمام جزء')
  const [certDetail, setCertDetail] = useState('')

  const load = useCallback(async () => {
    if (demo) {
      setData({
        studentId,
        summary: { totalLogs: 2, excellentCount: 2, distinctJuz: 1, certificateCount: 1 },
        logs: [
          { id: 'demo-1', logDate: new Date().toISOString().slice(0, 10), entryType: 'hifz', surahName: 'النبأ', ayahFrom: 1, ayahTo: 30, juzNumber: 30, grade: 'excellent', tajweedNotes: 'أحكام النون الساكنة متقنة', circleName: 'حلقة جزء عمّ', recordedBy: 'الإدارة' },
          { id: 'demo-2', logDate: new Date().toISOString().slice(0, 10), entryType: 'murajaah', surahName: 'النازعات', ayahFrom: 1, ayahTo: 46, juzNumber: 30, grade: 'excellent', tajweedNotes: null, circleName: 'حلقة جزء عمّ', recordedBy: 'الإدارة' },
        ],
        certificates: [
          { id: 'demo-c1', verificationCode: 'HAFS-2026-DEMO01', title: 'شهادة إتمام جزء عمّ', achievementDetail: 'لإتمام حفظ ومراجعة جزء عمّ كاملًا بتقدير ممتاز وإتقان لأحكام التجويد.', issuedOn: new Date().toISOString().slice(0, 10), circleName: 'حلقة جزء عمّ' },
        ],
      })
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await request<HifzResponse>(`/api/v1/hifz/student/${studentId}`)
      if (res.studentId !== studentId || !Array.isArray(res.logs) || !Array.isArray(res.certificates)) throw new Error('record')
      setData(res)
    } catch {
      setData(null); setPreviewCert(null)
      setError('تعذر تحميل سجل الحفظ والمراجعة حاليًا.')
    } finally {
      setLoading(false)
    }
  }, [studentId, demo])

  useEffect(() => { void load() }, [load])

  const submitLog = async (e: FormEvent) => {
    e.preventDefault()
    if (!grade || saving) return
    if (ayahTo && (!ayahFrom || Number(ayahTo) < Number(ayahFrom))) { setError('راجع بداية نطاق الآيات ونهايته.'); return }
    if (surahName.trim().length < 2) { setError('اكتب اسم السورة.'); return }
    setSaving(true); setError(''); setNotice('')
    try {
      await request('/api/v1/hifz/logs', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          circleId,
          entryType,
          surahName: surahName.trim(),
          ayahFrom: ayahFrom ? Number(ayahFrom) : null,
          ayahTo: ayahTo ? Number(ayahTo) : null,
          juzNumber: juzNumber ? Number(juzNumber) : null,
          grade,
          tajweedNotes: tajweedNotes.trim() || null,
        }),
      })
      setGrade(''); setSurahName(''); setAyahFrom(''); setAyahTo(''); setJuzNumber(''); setTajweedNotes('')
      setShowLogForm(false)
      setNotice('تم حفظ سجل التسميع بنجاح.')
      await load()
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'تعذر حفظ سجل التسميع.')
    } finally {
      setSaving(false)
    }
  }

  const removeLog = async (id: string) => {
    if (demo) return
    setSaving(true); setError(''); setNotice('')
    try {
      await request(`/api/v1/hifz/logs/${id}`, { method: 'DELETE' })
      await load()
    } catch {
      setError('تعذر حذف السجل.')
    } finally {
      setSaving(false)
    }
  }

  const submitCert = async (e: FormEvent) => {
    e.preventDefault()
    if (certTitle.trim().length < 4 || certDetail.trim().length < 4) {
      setError('اكتب عنوان الشهادة وتفاصيل الإنجاز.')
      return
    }
    setSaving(true); setError(''); setNotice('')
    try {
      const issued = await request<StudentCertificateItem>('/api/v1/hifz/certificates', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          circleId,
          title: certTitle.trim(),
          achievementDetail: certDetail.trim(),
        }),
      })
      setCertDetail('')
      setShowCertForm(false)
      setNotice(`تم إصدار الشهادة بكود تحقق ${issued.verificationCode}.`)
      setPreviewCert(issued)
      await load()
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'تعذر إصدار الشهادة.')
    } finally {
      setSaving(false)
    }
  }

  if (!data) return loading
    ? <p className="portal-muted" role="status">{tr('جارٍ تحميل سجل الحفظ…', 'Loading memorization log…')}</p>
    : <div className="hifz-wrap"><p role="alert" className="hifz-error">{studentName} · {tr(error, 'Unable to load this student’s record.')}</p>
      <button type="button" className="hifz-btn" onClick={() => void load()}>{tr('إعادة المحاولة', 'Try again')}</button></div>
  const { summary } = data

  return (
    <div className="hifz-wrap">
      <div className="hifz-head">
        <h3><BookMarked size={17} aria-hidden="true" /> {tr('سجل الحفظ والمراجعة والشهادات', 'Memorization Log & Certificates')}</h3>
        {!demo && (canWrite || canIssueCertificate) && (
          <div className="hifz-head-actions">
            {canWrite && (
              <button type="button" className="hifz-btn primary" onClick={() => { setShowLogForm((v) => !v); setShowCertForm(false) }}>
                <Plus size={15} /> {tr('تسجيل تسميع', 'Log Recitation')}
              </button>
            )}
            {canIssueCertificate && (
              <button type="button" className="hifz-btn gold" onClick={() => { setShowCertForm((v) => !v); setShowLogForm(false) }}>
                <Award size={15} /> {tr('إصدار شهادة معتمدة', 'Issue Certificate')}
              </button>
            )}
          </div>
        )}
      </div>

      {error && <p className="hifz-error" role="alert">{error}</p>}
      {notice && <p className="hifz-ok" role="status">{notice}</p>}

      {!showLogForm && !showCertForm && <ReviewPassage logs={data.logs} circleId={canWrite ? circleId : undefined}
        onAssess={canWrite && !demo ? log => {
          setEntryType('murajaah')
          setSurahName(log.surahName)
          setAyahFrom(String(log.ayahFrom ?? ''))
          setAyahTo(String(log.ayahTo ?? ''))
          setJuzNumber(String(log.juzNumber ?? ''))
          setGrade('')
          setTajweedNotes('')
          setNotice('')
          setError('')
          setShowLogForm(true)
        } : undefined} />}
      <div className="hifz-kpis">
        <div className="hifz-kpi is-accent"><span>{tr('إجمالي التسميع', 'Total Logs')}</span><strong>{summary.totalLogs}</strong></div>
        <div className="hifz-kpi"><span>{tr('تقدير ممتاز', 'Excellent')}</span><strong>{summary.excellentCount}</strong></div>
        <div className="hifz-kpi is-gold"><span>{tr('أجزاء تدرّبت عليها', 'Juz practiced')}</span><strong>{summary.distinctJuz}</strong></div>
        <div className="hifz-kpi is-gold"><span>{tr('الشهادات', 'Certificates')}</span><strong>{summary.certificateCount}</strong></div>
      </div>

      {showLogForm && canWrite && (
        <form className="hifz-form" onSubmit={submitLog}>
          <div className="hifz-form-grid">
            <label className="hifz-field">
              النوع
              <select value={entryType} onChange={(e) => setEntryType(e.target.value as typeof entryType)}>
                <option value="hifz">حفظ جديد</option>
                <option value="murajaah">مراجعة</option>
                <option value="tilawah">تلاوة</option>
                <option value="tajweed">تجويد</option>
              </select>
            </label>
            <label className="hifz-field">
              اسم السورة
              <input list="dar-surah-list" value={surahName} onChange={(e) => setSurahName(e.target.value)} placeholder="مثال: البقرة" required maxLength={80} />
              <datalist id="dar-surah-list">{COMMON_SURAHS.map((s) => <option key={s} value={s} />)}</datalist>
            </label>
            <label className="hifz-field">
              من آية
              <input type="number" min={1} max={286} value={ayahFrom} onChange={(e) => setAyahFrom(e.target.value)} placeholder="1" />
            </label>
            <label className="hifz-field">
              إلى آية
              <input type="number" min={Number(ayahFrom) || 1} max={286} value={ayahTo} onChange={(e) => setAyahTo(e.target.value)} placeholder="20" />
            </label>
            <label className="hifz-field">
              الجزء (1–30)
              <input type="number" min={1} max={30} value={juzNumber} onChange={(e) => setJuzNumber(e.target.value)} placeholder="30" />
            </label>
            <label className="hifz-field">
              التقدير
              <select required value={grade} onChange={(e) => setGrade(e.target.value as typeof grade)}>
                <option value="">{tr('اختر التقدير', 'Choose a grade')}</option>
                <option value="excellent">ممتاز</option>
                <option value="very_good">جيد جدًا</option>
                <option value="good">جيد</option>
                <option value="needs_review">يحتاج مراجعة</option>
              </select>
            </label>
          </div>
          <label className="hifz-field">
            ملاحظات التجويد والأداء (اختياري)
            <textarea value={tajweedNotes} onChange={(e) => setTajweedNotes(e.target.value)} maxLength={600} placeholder="مثال: إتقان في الغنن والمدود، يُرجى مراجعة المقطع الأخير." />
          </label>
          <div className="hifz-form-foot">
            <button type="button" className="hifz-btn" onClick={() => setShowLogForm(false)}>إلغاء</button>
            <button type="submit" className="hifz-btn primary" disabled={saving}>{saving ? 'جارٍ الحفظ…' : 'حفظ التسميع'}</button>
          </div>
        </form>
      )}

      {showCertForm && canIssueCertificate && (
        <form className="hifz-form" onSubmit={submitCert}>
          <label className="hifz-field">
            عنوان الشهادة
            <input value={certTitle} onChange={(e) => setCertTitle(e.target.value)} required maxLength={160} placeholder="شهادة إتمام جزء عمّ" />
          </label>
          <label className="hifz-field">
            تفاصيل الإنجاز
            <textarea value={certDetail} onChange={(e) => setCertDetail(e.target.value)} required maxLength={600} placeholder="لإتمام حفظ ومراجعة جزء عمّ كاملًا بتقدير ممتاز وإتقان لأحكام التجويد." />
          </label>
          <div className="hifz-form-foot">
            <button type="button" className="hifz-btn" onClick={() => setShowCertForm(false)}>إلغاء</button>
            <button type="submit" className="hifz-btn gold" disabled={saving}>{saving ? 'جارٍ الإصدار…' : 'إصدار وعرض الشهادة'}</button>
          </div>
        </form>
      )}

      <>
          {(data?.certificates?.length ?? 0) > 0 && (
            <div className="hifz-certs">
              {data!.certificates.map((cert) => (
                <article className="hifz-cert-card" key={cert.id}>
                  <strong><Award size={16} aria-hidden="true" /> {cert.title}</strong>
                  <p>{cert.achievementDetail}</p>
                  <div className="hifz-cert-foot">
                    <span className="hifz-cert-code" dir="ltr">{cert.verificationCode}</span>
                    <span>{cert.issuedOn}</span>
                    <button type="button" className="hifz-btn gold" onClick={() => setPreviewCert(cert)}>
                      <Printer size={14} /> {tr('عرض وطباعة', 'View & Print')}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {(data?.logs?.length ?? 0) === 0 ? (
            <p className="portal-muted">{tr('لا توجد سجلات حفظ أو مراجعة مسجّلة حتى الآن.', 'No memorization or review logs recorded yet.')}</p>
          ) : (
            <ul className="hifz-list">
              {data!.logs.map((row) => (
                <li className="hifz-row" key={row.id}>
                  <div className="hifz-row-main">
                    <div className="hifz-row-title">
                      <span className={`hifz-badge type-${row.entryType}`}>{typeLabel(row.entryType)}</span>
                      <strong>{tr('سورة', 'Surah')} {row.surahName}</strong>
                      {row.ayahFrom != null && <span>({tr('الآيات', 'Ayahs')} {row.ayahFrom}{row.ayahTo ? ` – ${row.ayahTo}` : ''})</span>}
                      {row.juzNumber != null && <span className="hifz-badge">{tr('الجزء', 'Juz')} {row.juzNumber}</span>}
                    </div>
                    <div className="hifz-row-meta">
                      {row.logDate}{row.circleName ? ` · ${row.circleName}` : ''}{row.recordedBy ? ` · ${row.recordedBy}` : ''}
                    </div>
                    {row.tajweedNotes && <p className="hifz-row-note">{row.tajweedNotes}</p>}
                  </div>
                  <div className="hifz-row-side">
                    <span className={`hifz-badge grade-${row.grade}`}>{gradeLabel(row.grade)}</span>
                    {canWrite && !demo && (
                      <button type="button" className="hifz-btn danger" aria-label="حذف السجل" title="حذف السجل" disabled={saving} onClick={() => void removeLog(row.id)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </>

      {previewCert && (
        <div className="hifz-modal-backdrop" role="dialog" aria-modal="true" aria-label="معاينة الشهادة" onClick={() => setPreviewCert(null)}>
          <div className="hifz-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="hifz-cert-sheet">
              <div className="hifz-cert-bismillah">بسم الله الرحمن الرحيم</div>
              <div className="hifz-cert-academy">دار الإمام حفص للقرآن الكريم والتجويد</div>
              <h2 className="hifz-cert-title">{previewCert.title}</h2>
              <div>تُمنح هذه الشهادة تقديرًا واعتزازًا للطالب / الطالبة</div>
              <div className="hifz-cert-student">{studentName}</div>
              <p className="hifz-cert-detail">{previewCert.achievementDetail}</p>
              <div className="hifz-cert-meta">
                <span>تاريخ الإصدار: <strong>{previewCert.issuedOn}</strong></span>
                {previewCert.circleName && <span>الحلقة: <strong>{previewCert.circleName}</strong></span>}
                <span>كود التحقق الرسمي: <strong dir="ltr">{previewCert.verificationCode}</strong></span>
              </div>
            </div>
            <div className="hifz-modal-actions">
              <button type="button" className="hifz-btn" onClick={() => setPreviewCert(null)}><X size={15} /> إغلاق</button>
              <button type="button" className="hifz-btn primary" onClick={() => window.print()}><Printer size={15} /> طباعة / حفظ PDF</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
