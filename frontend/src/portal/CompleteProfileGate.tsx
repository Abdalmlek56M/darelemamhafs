import { useEffect, useState, type FormEvent } from 'react'
import { BookOpen, CheckCircle2, LogOut, MessageCircle, RefreshCw, Send } from 'lucide-react'
import { request } from '../services/apiClient'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
import {
  birthDateRange,
  countryOptions,
  MARITAL_STATUS_OPTIONS,
  maritalOptionLabel,
  nationalityOptions,
  nativeLanguageOptions,
  emptyProfileDraft,
  validateProfileStep,
  type MaritalStatusCode,
  type ProfileDraft,
  type ProfileGender,
} from '../login/profileOptions'
import '../login/login.css'
import './portal.css'
import './profile-review.css'

type ProfileResponse = {
  id: string
  revision: string
  reviewRequestedAt?: string | null
  displayName?: string
  email?: string | null
  firstName?: string | null
  middleName?: string | null
  lastName?: string | null
  country?: string | null
  nationality?: string | null
  dateOfBirth?: string | null
  phone?: string | null
  isWhatsappConfirmed?: boolean
  whatsappPhone?: string | null
  telegramHandle?: string | null
  nativeLanguage?: string | null
  maritalStatus?: string | null
  gender?: string | null
}

type Props = {
  onCompleted: (displayName: string) => void
  onLogout?: () => void
  onCancel?: () => void
  userId?: string
  endpoint?: string
}

export default function CompleteProfileGate({ onCompleted, onLogout, onCancel, userId, endpoint = '/api/v1/auth/me/profile' }: Props) {
  const { locale, dir, isEn, tr, t } = useLocale()
  const [draft, setDraft] = useState<ProfileDraft>(() => emptyProfileDraft(locale))
  const [email, setEmail] = useState<string | null>(null)
  const [revision, setRevision] = useState('')
  const [requested, setRequested] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [stale, setStale] = useState(false)
  const reload = () => {
    setRevision('')
    setError(null)
    setStale(false)
    setLoading(true)
    setAttempt(n => n + 1)
  }
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{ text: string; hint: string } | null>(null)

  useEffect(() => {
    let active = true
    request<ProfileResponse>(endpoint)
      .then((p) => {
        if (!active) return
        if (!p.revision || (userId && p.id !== userId)) throw new Error('profile changed')
        setRevision(p.revision)
        setRequested(Boolean(p.reviewRequestedAt))
        setEmail(p.email ?? null)
        setDraft(() => ({
          firstName: p.firstName ?? '',
          middleName: p.middleName ?? '',
          lastName: p.lastName ?? '',
          country: p.country ?? '',
          nationality: p.nationality ?? '',
          dateOfBirth: p.dateOfBirth ?? '',
          phone: p.phone ?? '',
          isWhatsappConfirmed: p.phone ? Boolean(p.isWhatsappConfirmed) : true,
          whatsappPhone: p.whatsappPhone ?? '',
          telegramHandle: p.telegramHandle ?? '',
          nativeLanguage: p.nativeLanguage ?? '',
          maritalStatus: (p.maritalStatus ?? '') as MaritalStatusCode,
          gender: (p.gender === 'male' || p.gender === 'female' ? p.gender : '') as ProfileGender,
        }))
      })
      .catch(() => { if (active) setRevision('') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt, endpoint, userId])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!revision || stale || saving) return
    setError(null)
    if (draft.firstName.trim().length < 2) {
      setError({ text: tr('الاسم الأول مطلوب.', 'First name is required.'), hint: tr('اكتب اسمك الأول (حرفان على الأقل).', 'Enter your first name (at least 2 characters).') })
      return
    }
    if (draft.middleName.trim().length < 2) {
      setError({ text: tr('الاسم الأوسط مطلوب.', 'Middle name is required.'), hint: tr('اكتب الاسم الأوسط (حرفان على الأقل).', 'Enter your middle name (at least 2 characters).') })
      return
    }
    if (draft.lastName.trim().length < 2) {
      setError({ text: tr('لقب العائلة مطلوب.', 'Family name is required.'), hint: tr('اكتب لقب العائلة (حرفان على الأقل).', 'Enter your family name (at least 2 characters).') })
      return
    }
    if (draft.gender !== 'male' && draft.gender !== 'female') {
      setError({ text: tr('النوع مطلوب.', 'Gender is required.'), hint: tr('اختر النوع (ذكر أو أنثى) لتحديد الحلقات المناسبة لك.', 'Choose male or female so we only show circles matching your section.') })
      return
    }
    if (!draft.maritalStatus) {
      setError({ text: tr('اختر الحالة الاجتماعية.', 'Choose your marital status.'), hint: tr('يمكنك اختيار عدم الإفصاح.', 'You may prefer not to say.') })
      return
    }
    const err = validateProfileStep(draft, locale)
    if (err) {
      setError(err)
      return
    }
    setSaving(true)
    try {
      const updated = await request<{ displayName: string }>(endpoint, {
        method: 'PUT',
        body: JSON.stringify({
          revision,
          firstName: draft.firstName.trim(),
          middleName: draft.middleName.trim(),
          lastName: draft.lastName.trim(),
          country: draft.country.trim(),
          nationality: draft.nationality.trim(),
          dateOfBirth: draft.dateOfBirth,
          phone: draft.phone.trim(),
          isWhatsappConfirmed: draft.isWhatsappConfirmed,
          whatsappPhone: draft.isWhatsappConfirmed ? null : draft.whatsappPhone.trim(),
          telegramHandle: draft.telegramHandle.trim() || null,
          nativeLanguage: draft.nativeLanguage.trim(),
          maritalStatus: draft.maritalStatus,
          gender: draft.gender,
        }),
      })
      onCompleted(updated.displayName)
    } catch (e) {
      if ((e as { status?: number })?.status === 409) { setStale(true); return }
      setError({
        text: e instanceof Error && e.message ? e.message : tr('تعذّر حفظ البيانات.', 'Could not save your profile.'),
        hint: tr('تأكد من صحة الحقول المطلوبة وحاول مرة أخرى.', 'Check the required fields and try again.'),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="portal-page profile-editor" dir={dir}>
      <header className="portal-top">
        <span className="portal-mark" aria-hidden="true"><BookOpen size={22} /></span>
        <div>
          <small>{t('common.brandDefault')}</small>
          <h1>{tr('بيانات الحساب', 'Account details')}</h1>
        </div>
        {onCancel && <button type="button" className="review-close" onClick={onCancel} disabled={saving}>{tr('إلغاء', 'Cancel')}</button>}
        {onLogout && <>
          <LanguageToggle compact />
          <ThemeToggle className="portal-icon" />
        <button type="button" className="portal-icon" aria-label={t('common.logout')} title={t('common.logout')} onClick={onLogout}>
          <LogOut size={20} />
        </button>
        </>}
      </header>

      <main className="portal-main">
        <section className="portal-card complete-profile-card">
          <div className="complete-profile-intro">
            <span className="eyebrow">{requested ? tr('طلب من إدارة الدار', 'Requested by the academy') : tr('الملف الشخصي', 'My profile')}</span>
            <h2>{onCancel ? tr('راجع بياناتك', 'Review your details') : tr('أكمل البيانات المطلوبة للمتابعة', 'Complete the required details to continue')}</h2>
            {email && <bdi className="portal-muted">{email}</bdi>}
            <p className="portal-muted">{onCancel ? tr('صحّح أي تغيير ثم احفظ، حتى لو كانت البيانات صحيحة بالفعل.', 'Check the details and save even if nothing has changed.') : tr('احتفظنا ببياناتك السابقة. أكمل الحقول المميزة بنجمة.', 'We kept your existing details. Complete the fields marked with an asterisk.')}</p>
          </div>

          {loading ? (
            <p role="status" className="portal-muted">{tr('جارٍ تحميل بيانات الحساب…', 'Loading account details…')}</p>
          ) : !revision ? (
            <div role="alert">
              <p>{tr('تعذّر تحميل بيانات هذا الحساب.', 'Could not load this account.')}</p>
              <button className="primary-button" type="button" onClick={reload}>{tr('إعادة المحاولة', 'Retry')}</button>
            </div>
          ) : (
            <form onSubmit={(e) => void submit(e)} className="auth-form reg-wizard" noValidate>
              <div className="reg-grid-3">
                <label className="form-field">
                  <span>{tr('الاسم الأول *', 'First Name *')}</span>
                  <input required minLength={2} maxLength={80} placeholder={tr('مثال: أحمد', 'e.g. Ahmad')} value={draft.firstName} onChange={(e) => setDraft((s) => ({ ...s, firstName: e.target.value }))} />
                </label>
                <label className="form-field">
                  <span>{tr('الاسم الأوسط *', 'Middle Name *')}</span>
                  <input required minLength={2} maxLength={80} placeholder={tr('مثال: محمود', 'e.g. Mahmoud')} value={draft.middleName} onChange={(e) => setDraft((s) => ({ ...s, middleName: e.target.value }))} />
                </label>
                <label className="form-field">
                  <span>{tr('لقب العائلة *', 'Last Name *')}</span>
                  <input required minLength={2} maxLength={80} placeholder={tr('مثال: الشافعي', 'e.g. Al-Shafei')} value={draft.lastName} onChange={(e) => setDraft((s) => ({ ...s, lastName: e.target.value }))} />
                </label>
              </div>

              <div className="reg-grid-2">
                <label className="form-field">
                  <span>{tr('النوع *', 'Gender *')}</span>
                  <select required value={draft.gender ?? ''} onChange={(e) => setDraft((s) => ({ ...s, gender: e.target.value as ProfileGender }))}>
                    <option value="">{tr('اختر النوع', 'Choose gender')}</option>
                    <option value="female">{tr('أنثى', 'Female')}</option>
                    <option value="male">{tr('ذكر', 'Male')}</option>
                  </select>
                </label>
                <label className="form-field">
                  <span>{tr('الحالة الاجتماعية *', 'Marital Status *')}</span>
                  <select required value={draft.maritalStatus} onChange={(e) => setDraft((s) => ({ ...s, maritalStatus: e.target.value as MaritalStatusCode }))}>
                    <option value="">{tr('اختر الحالة', 'Choose status')}</option>
                    {MARITAL_STATUS_OPTIONS.map((o) => <option key={o.code} value={o.code}>{maritalOptionLabel(o, draft.gender ?? '', locale)}</option>)}
                  </select>
                </label>
              </div>

              <div className="reg-grid-2">
                <label className="form-field">
                  <span>{tr('بلد الإقامة *', 'Country of Residence *')}</span>
                  <input required list="cp-countries" maxLength={80} placeholder={tr('اختر أو اكتب البلد', 'Select or type country')} value={draft.country} onChange={(e) => setDraft((s) => ({ ...s, country: e.target.value }))} />
                  <datalist id="cp-countries">{countryOptions(locale).map((c) => <option key={c} value={c} />)}</datalist>
                </label>
                <label className="form-field">
                  <span>{tr('الجنسية *', 'Nationality *')}</span>
                  <input required list="cp-nationalities" maxLength={80} placeholder={tr('اختر أو اكتب الجنسية', 'Select or type nationality')} value={draft.nationality} onChange={(e) => setDraft((s) => ({ ...s, nationality: e.target.value }))} />
                  <datalist id="cp-nationalities">{nationalityOptions(locale).map((n) => <option key={n} value={n} />)}</datalist>
                </label>
              </div>

              <div className="reg-grid-2">
                <label className="form-field">
                  <span>{tr('تاريخ الميلاد *', 'Date of Birth *')}</span>
                  <input required type="date" {...birthDateRange()} value={draft.dateOfBirth} onChange={(e) => setDraft((s) => ({ ...s, dateOfBirth: e.target.value }))} />
                </label>
                <label className="form-field">
                  <span>{tr('اللغة الأم *', 'Native Language *')}</span>
                  <input required list="cp-languages" maxLength={60} value={draft.nativeLanguage} onChange={(e) => setDraft((s) => ({ ...s, nativeLanguage: e.target.value }))} />
                  <datalist id="cp-languages">{nativeLanguageOptions(locale).map((l) => <option key={l} value={l} />)}</datalist>
                </label>
              </div>

              <label className="form-field">
                <span>{tr('رقم الموبايل (مع كود الدولة) *', 'Mobile Number (with country code) *')}</span>
                <input required type="tel" dir="ltr" maxLength={30} placeholder="+201012345678" value={draft.phone} onChange={(e) => setDraft((s) => ({ ...s, phone: e.target.value }))} />
              </label>

              <label className="wa-confirm-box">
                <input type="checkbox" checked={draft.isWhatsappConfirmed} onChange={(e) => setDraft((s) => ({ ...s, isWhatsappConfirmed: e.target.checked }))} />
                <span className="wa-confirm-copy">
                  <strong><MessageCircle size={15} /> {tr('أؤكّد أن هذا الرقم عليه واتساب', 'I confirm this number is active on WhatsApp')}</strong>
                  <small>{tr('نستخدمه للتواصل المباشر وتنبيهات الحلقات.', 'Used for direct communication and session reminders.')}</small>
                </span>
              </label>

              {!draft.isWhatsappConfirmed && (
                <label className="form-field">
                  <span>{tr('رقم الواتساب للتواصل (مطلوب) *', 'WhatsApp Contact Number (Required) *')}</span>
                  <input required type="tel" dir="ltr" maxLength={30} placeholder="+201012345678" value={draft.whatsappPhone} onChange={(e) => setDraft((s) => ({ ...s, whatsappPhone: e.target.value }))} />
                </label>
              )}

              <label className="form-field">
                <span><Send size={13} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 4 }} /> {tr('رقم أو يوزر تليجرام (اختياري)', 'Telegram Username or Phone (Optional)')}</span>
                <input type="text" dir="ltr" maxLength={80} placeholder={tr('@username أو +2010...', '@username or +2010...')} value={draft.telegramHandle} onChange={(e) => setDraft((s) => ({ ...s, telegramHandle: e.target.value }))} />
              </label>

              {error && <div className="login-error" role="alert"><strong>{error.text}</strong><span>{error.hint}</span></div>}

              {stale && <div role="alert" className="login-error">
                <strong>{tr('تغيّرت البيانات أو وصل طلب أحدث. أعد التحميل قبل الحفظ.', 'A newer update is available. Reload before saving.')}</strong>
                <button type="button" onClick={reload}>{tr('إعادة تحميل البيانات', 'Reload details')}</button>
              </div>}
              <button type="submit" className="primary-button full-width" disabled={saving || stale}>
                {saving ? <RefreshCw className="spin" size={16} /> : <CheckCircle2 size={16} />} {onCancel ? tr('تأكيد وحفظ البيانات', 'Confirm and save') : tr('حفظ البيانات والمتابعة للبوابة', 'Save & Continue to Portal')}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  )
}
