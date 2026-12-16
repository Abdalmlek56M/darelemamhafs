import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, CheckCircle2, Clock, GraduationCap, LogIn, RefreshCw, Send, UserPlus, XCircle } from 'lucide-react'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { circleTypeLabels } from '../domain/labels'
import { useLocale } from '../i18n'
import { circleHubApi, type PublicCircleInvite } from './circleHubApi'
import './circleHub.css'

export default function CircleJoinPage({ code }: { code: string }) {
  const { dir, isEn, tr, t } = useLocale()
  const [invite, setInvite] = useState<PublicCircleInvite | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await circleHubApi.getPublicInvite(code)
      setInvite(data)
      document.title = tr(`الانضمام إلى ${data.circleName} — دار الإمام حفص`, `Join ${data.circleName} — Dar Al-Imam Hafs`)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : tr('رابط الدعوة غير صالح أو منتهي.', 'This invite link is invalid or expired.'))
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
      setSuccessMsg(tr('تم إرسال طلب انضمامك بنجاح! سيصلك التفعيل فور قبول المشرف أو الإدارة.', 'Your join request has been sent! Access will activate once approved by a supervisor or admin.'))
      await load()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : tr('تعذّر إرسال طلب الانضمام.', 'Could not submit your join request.'))
    } finally {
      setSubmitting(false)
    }
  }

  const nextUrl = encodeURIComponent(`/join/${code}`)
  const typeLabel = invite?.circleType === 'individual'
    ? tr(circleTypeLabels.individual, 'One-on-One')
    : invite?.circleType === 'group'
      ? tr(circleTypeLabels.group, 'Group Circle')
      : tr('حلقة', 'Circle')

  return (
    <div className="ch-page" dir={dir}>
      <div className="ch-center-wrap">
        <section className="ch-join-card">
          <div className="ch-join-head">
            <span className="ch-brand-chip"><BookOpen size={16} /> {t('common.brandDefault')}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <LanguageToggle />
              <ThemeToggle />
            </div>
          </div>

          {loading ? (
            <p role="status" style={{ textAlign: 'center', color: 'var(--muted)' }}>{tr('جارٍ تحميل بيانات الحلقة…', 'Loading circle details…')}</p>
          ) : !invite ? (
            <div className="ch-status-banner is-bad" role="alert">
              <strong>{tr('تعذّر فتح رابط الدعوة', 'Unable to open invite link')}</strong>
              <span>{error || tr('تأكد من صحة الرابط أو اطلب رابطًا محدثًا من المشرف.', 'Check the link or ask your supervisor for an updated invite link.')}</span>
              <a className="ch-btn ch-btn-ghost" href="/">{tr('العودة للصفحة الرئيسية', 'Back to Home')}</a>
            </div>
          ) : (
            <>
              <div className="ch-circle-hero">
                <h1>{invite.circleName}</h1>
                <div className="ch-meta-pills">
                  <span className="ch-pill is-gold">{typeLabel}</span>
                  {invite.audienceGender === 'female' && <span className="ch-pill">{tr('للنساء', 'Women only')}</span>}
                  {invite.audienceGender === 'male' && <span className="ch-pill">{tr('للرجال', 'Men only')}</span>}
                  {invite.isChildren && <span className="ch-pill">{tr('أطفال', 'Children')}</span>}
                  {invite.teacherName && <span className="ch-pill"><GraduationCap size={15} /> {tr('أ.', 'T.')} {invite.teacherName}</span>}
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
                  <strong>{tr('رابط الانضمام لهذه الحلقة متوقف حاليًا', 'This circle’s invite link is currently paused')}</strong>
                  <span>{tr('تواصل مع إدارة الدار أو المشرف إذا كنت ترغب في الالتحاق بالحلقة.', 'Please contact administration or a supervisor if you would like to enroll.')}</span>
                </div>
              ) : !invite.authenticated ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner">
                    <strong>{tr('خطوة واحدة للانضمام', 'One step away from joining')}</strong>
                    <span>{tr('أنشئ حساب طالب أو سجّل الدخول بحساب الطالب لطلب الانضمام. يتابع ولي الأمر من بوابته بعد الربط.', 'Create a student account or sign in as a student. Guardians can follow progress after linking.')}</span>
                  </div>
                  <a className="ch-btn ch-btn-primary" href={`/login?mode=register&next=${nextUrl}`}>
                    <UserPlus size={18} /> {tr('إنشاء حساب جديد والانضمام', 'Create Account & Join')}
                  </a>
                  <a className="ch-btn ch-btn-ghost" href={`/login?next=${nextUrl}`}>
                    <LogIn size={18} /> {tr('لديّ حساب بالفعل — تسجيل الدخول', 'I already have an account — Sign In')}
                  </a>
                </div>
              ) : !invite.studentAccount ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner">
                    <strong>{tr('الدعوة مخصّصة لحساب الطالب', 'This invitation is for student accounts')}</strong>
                    <span>{tr('يقدّم الطالب الطلب من حسابه. يتابع ولي الأمر تقدّم الأبناء بعد ربط حسابه بهم من الإدارة.', 'Students apply from their accounts. Guardians follow their children once the academy links their accounts.')}</span>
                  </div>
                  <a className="ch-btn ch-btn-ghost" href="/portal">{tr('العودة إلى بوابتي', 'Return to my portal')}</a>
                </div>
              ) : !invite.profileCompleted ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner is-warn">
                    <strong>{tr('أكمل بيانات ملفك الشخصي أولًا', 'Complete your profile first')}</strong>
                    <span>{tr('نحتاج استكمال بياناتك الأساسية ورقم الواتساب قبل قبول طلب الانضمام للحلقة.', 'Please complete your personal details and WhatsApp number before joining.')}</span>
                  </div>
                  <a className="ch-btn ch-btn-primary" href={`/portal?next=${nextUrl}`}>
                    {tr('استكمال البيانات الآن', 'Complete Profile Now')} <ArrowIcon size={16} />
                  </a>
                </div>
              ) : invite.genderMismatch ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner is-bad">
                    <strong>
                      {invite.audienceGender === 'female'
                        ? tr('هذه الحلقة مخصّصة للنساء فقط', 'This circle is for women only')
                        : tr('هذه الحلقة مخصّصة للرجال فقط', 'This circle is for men only')}
                    </strong>
                    <span>{tr('لا يمكن إرسال طلب انضمام لهذه الحلقة لأن فئة الحلقة لا تطابق نوع حسابك.', 'You cannot apply to this circle because its section does not match your account gender.')}</span>
                  </div>
                  <a className="ch-btn ch-btn-ghost" href="/portal">{tr('العودة إلى بوابتك', 'Return to Your Portal')}</a>
                </div>
              ) : invite.membershipStatus === 'member' ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner is-ok">
                    <strong><CheckCircle2 size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> {tr('أنت منضم بالفعل إلى هذه الحلقة!', 'You are already a member of this circle!')}</strong>
                    <span>{tr('يمكنك الدخول مباشرة إلى مساحة الحلقة لمتابعة المحتوى والملفات والشات والحضور المباشر.', 'Enter the Circle Hub to access shared content, files, chat, and live sessions.')}</span>
                  </div>
                  <a className="ch-btn ch-btn-primary" href={`/circle/${invite.circleId}`}>
                    {tr('دخول مساحة الحلقة', 'Open Circle Hub')} <ArrowIcon size={17} />
                  </a>
                </div>
              ) : invite.membershipStatus === 'pending' ? (
                <div className="ch-actions-stack">
                  <div className="ch-status-banner is-warn">
                    <strong><Clock size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> {tr('طلبك قيد المراجعة', 'Your request is under review')}</strong>
                    <span>{tr('تم استلام طلب انضمامك بنجاح. فور قبوله من المشرف أو الإدارة ستُفتح لك مساحة الحلقة تلقائيًا في بوابتك.', 'We received your request. Once approved by a supervisor or admin, the Circle Hub will open automatically in your portal.')}</span>
                  </div>
                  <a className="ch-btn ch-btn-ghost" href="/portal">{tr('الانتقال إلى بوابتك', 'Go to Your Portal')}</a>
                </div>
              ) : (
                <form onSubmit={(e) => void submitRequest(e)} className="ch-actions-stack">
                  {invite.membershipStatus === 'rejected' && (
                    <div className="ch-status-banner is-bad">
                      <strong><XCircle size={16} style={{ verticalAlign: '-3px', marginInlineEnd: 6 }} /> {tr('تم رفض طلبك السابق', 'Your previous request was declined')}</strong>
                      {invite.reviewNote && <span>{tr('ملاحظة الإشراف:', 'Reviewer note:')} {invite.reviewNote}</span>}
                      <span>{tr('يمكنك إعادة إرسال الطلب مع توضيح إضافي إذا رغبت.', 'You can submit a new request with additional notes if needed.')}</span>
                    </div>
                  )}
                  <label className="form-field">
                    <span>{tr('ملاحظة للمشرف أو المعلم (اختياري)', 'Note for Supervisor or Teacher (Optional)')}</span>
                    <textarea
                      className="ch-textarea"
                      maxLength={600}
                      placeholder={tr('مثال: مستواي الحالي في الحفظ أو أي ملاحظة تود إضافتها…', 'e.g., your current memorization level or any note…')}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="ch-btn ch-btn-primary" disabled={submitting}>
                    {submitting ? <RefreshCw className="spin" size={17} /> : <Send size={17} />} {tr('إرسال طلب الانضمام للحلقة', 'Send Join Request')}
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
