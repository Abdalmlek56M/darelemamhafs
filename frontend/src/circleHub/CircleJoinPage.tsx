import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, BookOpen, CalendarDays, CheckCircle2, Clock, GraduationCap, LogIn, RefreshCw, Send, UserPlus, XCircle } from 'lucide-react'
import ThemeToggle from '../components/common/ThemeToggle'
import { circleTypeLabels } from '../domain/labels'
import { circleHubApi, type PublicCircleInvite } from './circleHubApi'
import './circleHub.css'

export default function CircleJoinPage({ code }: { code: string }) {
  const [invite, setInvite] = useState<PublicCircleInvite | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await circleHubApi.getPublicInvite(code)
      setInvite(data)
      document.title = `الانضمام إلى ${data.circleName} — دار الإمام حفص`
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'رابط الدعوة غير صالح أو منتهي.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [code])

  const submitRequest = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await circleHubApi.submitJoinRequest(code, note)
      setSuccessMsg('تم إرسال طلب انضمامك بنجاح! سيصلك التفعيل فور قبول المشرف أو الإدارة.')
      await load()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'تعذّر إرسال طلب الانضمام.')
    } finally {
      setSubmitting(false)
    }
  }

  const nextUrl = encodeURIComponent(`/join/${code}`)

  return (
    <div className="ch-page" dir="rtl">
      <div className="ch-center-wrap">
        <section className="ch-join-card">
          <div className="ch-join-head">
            <span className="ch-brand-chip"><BookOpen size={16} /> دار الإمام حفص للقرآن والتجويد</span>
            <ThemeToggle />
          </div>

          {loading ? (
            <p role="status" style={{ textAlign: 'center', color: 'var(--muted)' }}>جارٍ تحميل بيانات الحلقة…</p>
          ) : !invite ? (
            <div className="ch-status-banner is-bad" role="alert">
              <strong>تعذّر فتح رابط الدعوة</strong>
              <span>{error || 'تأكد من صحة الرابط أو اطلب رابطًا محدثًا من المشرف.'}</span>
              <a className="ch-btn ch-btn-ghost" href="/">العودة للصفحة الرئيسية</a>
            </div>
          ) : (
            <>
              <div className="ch-circle-hero">
                <h1>{invite.circleName}</h1>
                <div className="ch-meta-pills">
                  <span className="ch-pill is-gold">{circleTypeLabels[invite.circleType as 'group' | 'individual'] ?? 'حلقة'}</span>
                  {invite.isChildren && <span className="ch-pill">أطفال</span>}
                  {invite.teacherName && <span className="ch-pill"><GraduationCap size={15} /> أ. {invite.teacherName}</span>}
                  {invite.scheduleText && <span className="ch-pill"><CalendarDays size={15} /> {invite.scheduleText}</span>}
                </div>
              </div>

              {invite.description && <p className="ch-desc-box">{invite.description}</p>}

              {successMsg && (
                <div className="ch-status-banner is-ok" role="status">
                  <strong><CheckCircle2 size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> {successMsg}</strong>
                </div>
              )}

              {error && (
                <div className="ch-status-banner is-bad" role="alert">
                  <strong>{error}</strong>
                </div>
              )}

              {!invite.isActive || !invite.inviteEnabled ? (
                <div className="ch-status-banner is-warn">
                  <strong>رابط الانضمام لهذه الحلقة متوقف حاليًا</strong>
                  <span>تواصل مع إدارة الدار أو المشرف إذا كنت ترغب في الالتحاق بالحلقة.</span>
                </div>
              ) : !invite.authenticated ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner">
                    <strong>خطوة واحدة للانضمام</strong>
                    <span>أنشئ حسابك الجديد (في خطوتين سريعتين) أو سجّل الدخول، ثم أرسل طلب الانضمام للحلقة مباشرة.</span>
                  </div>
                  <a className="ch-btn ch-btn-primary" href={`/login?mode=register&next=${nextUrl}`}>
                    <UserPlus size={18} /> إنشاء حساب جديد والانضمام
                  </a>
                  <a className="ch-btn ch-btn-ghost" href={`/login?next=${nextUrl}`}>
                    <LogIn size={18} /> لديّ حساب بالفعل — تسجيل الدخول
                  </a>
                </div>
              ) : !invite.profileCompleted ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner is-warn">
                    <strong>أكمل بيانات ملفك الشخصي أولًا</strong>
                    <span>نحتاج استكمال بياناتك الأساسية ورقم الواتساب قبل قبول طلب الانضمام للحلقة.</span>
                  </div>
                  <a className="ch-btn ch-btn-primary" href="/portal">
                    استكمال البيانات الآن <ArrowLeft size={16} />
                  </a>
                </div>
              ) : invite.membershipStatus === 'member' ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner is-ok">
                    <strong><CheckCircle2 size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> أنت منضم بالفعل إلى هذه الحلقة!</strong>
                    <span>يمكنك الدخول مباشرة إلى مساحة الحلقة لمتابعة المحتوى والملفات والشات والحضور المباشر.</span>
                  </div>
                  <a className="ch-btn ch-btn-primary" href={`/circle/${invite.circleId}`}>
                    دخول مساحة الحلقة <ArrowLeft size={17} />
                  </a>
                </div>
              ) : invite.membershipStatus === 'pending' ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner is-warn">
                    <strong><Clock size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> طلبك قيد المراجعة</strong>
                    <span>تم استلام طلب انضمامك بنجاح. فور قبوله من المشرف أو الإدارة ستُفتح لك مساحة الحلقة تلقائيًا في بوابتك.</span>
                  </div>
                  <a className="ch-btn ch-btn-ghost" href="/portal">الانتقال إلى بوابتك</a>
                </div>
              ) : (
                <form onSubmit={(e) => void submitRequest(e)} className="ch-actions-stack">
                  {invite.membershipStatus === 'rejected' && (
                    <div className="ch-status-banner is-bad">
                      <strong><XCircle size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> تم رفض طلبك السابق</strong>
                      {invite.reviewNote && <span>ملاحظة الإشراف: {invite.reviewNote}</span>}
                      <span>يمكنك إعادة إرسال الطلب مع توضيح إضافي إذا رغبت.</span>
                    </div>
                  )}
                  <label className="form-field">
                    <span>ملاحظة للمشرف أو المعلم (اختياري)</span>
                    <textarea
                      className="ch-textarea"
                      maxLength={600}
                      placeholder="مثال: مستواي الحالي في الحفظ أو أي ملاحظة تود إضافتها…"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="ch-btn ch-btn-primary" disabled={submitting}>
                    {submitting ? <RefreshCw className="spin" size={17} /> : <Send size={17} />} إرسال طلب الانضمام للحلقة
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}
