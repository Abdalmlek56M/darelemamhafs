import { useEffect, useState, type FormEvent } from 'react'
import { BookOpen, CheckCircle2, LogOut, MessageCircle, RefreshCw, Send } from 'lucide-react'
import { request } from '../services/apiClient'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
import {
  countryOptions,
  MARITAL_STATUS_OPTIONS,
  nationalityOptions,
  nativeLanguageOptions,
  emptyProfileDraft,
  validateProfileStep,
  type MaritalStatusCode,
  type ProfileDraft,
} from '../login/profileOptions'
import '../login/login.css'

type ProfileResponse = {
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
}

type Props = {
  onCompleted: (displayName: string) => void
  onLogout: () => void
}

export default function CompleteProfileGate({ onCompleted, onLogout }: Props) {
  const { locale, dir, isEn, tr, t } = useLocale()
  const [draft, setDraft] = useState<ProfileDraft>(() => emptyProfileDraft(locale))
  const [email, setEmail] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{ text: string; hint: string } | null>(null)

  useEffect(() => {
    let active = true
    request<ProfileResponse>('/api/v1/auth/me/profile')
      .then((p) => {
        if (!active) return
        setEmail(p.email ?? null)
        setDraft((prev) => ({
          ...prev,
          firstName: p.firstName ?? prev.firstName,
          middleName: p.middleName ?? prev.middleName,
          lastName: p.lastName ?? prev.lastName,
          country: p.country ?? prev.country,
          nationality: p.nationality ?? prev.nationality,
          dateOfBirth: p.dateOfBirth ?? prev.dateOfBirth,
          phone: p.phone ?? prev.phone,
          isWhatsappConfirmed: p.phone ? Boolean(p.isWhatsappConfirmed) : true,
          whatsappPhone: p.whatsappPhone ?? prev.whatsappPhone,
          telegramHandle: p.telegramHandle ?? prev.telegramHandle,
          nativeLanguage: p.nativeLanguage || prev.nativeLanguage,
          maritalStatus: (p.maritalStatus as MaritalStatusCode) || prev.maritalStatus,
        }))
      })
      .catch(() => { /* keep defaults */ })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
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
    const err = validateProfileStep(draft, locale)
    if (err) {
      setError(err)
      return
    }
    setSaving(true)
    try {
      const updated = await request<{ displayName: string }>('/api/v1/auth/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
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
        }),
      })
      onCompleted(updated.displayName)
    } catch (e) {
      setError({
        text: e instanceof Error && e.message ? e.message : tr('تعذّر حفظ البيانات.', 'Could not save your profile.'),
        hint: tr('تأكد من صحة الحقول المطلوبة وحاول مرة أخرى.', 'Check the required fields and try again.'),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="portal-page" dir={dir}>
      <header className="portal-top">
        <span className="portal-mark" aria-hidden="true"><BookOpen size={22} /></span>
        <div>
          <small>{t('common.brandDefault')}</small>
          <h1>{tr('استكمال بيانات الحساب', 'Complete Your Profile')}</h1>
        </div>
        <LanguageToggle />
        <ThemeToggle className="portal-icon" />
        <button type="button" className="portal-icon" aria-label={t('common.logout')} title={t('common.logout')} onClick={onLogout}>
          <LogOut size={20} />
        </button>
      </header>

      <main className="portal-main">
        <section className="portal-card complete-profile-card">
          <div className="complete-profile-intro">
            <span className="eyebrow">{tr('خطوة أخيرة لمرة واحدة', 'One-time final step')}</span>
            <h2>{tr('أكمل ملفك الشخصي للانضمام إلى حلقات الدار', 'Complete your profile to join academy circles')}</h2>
            <p className="portal-muted">
              {tr(
                `مرحبًا بك${email ? ` (${email})` : ''}! نحتاج هذه البيانات الأساسية لمتابعة حضورك والتواصل معك عبر واتساب.`,
                `Welcome${email ? ` (${email})` : ''}! We need these basic details to coordinate your circles and reach you on WhatsApp.`,
              )}
            </p>
          </div>

          {loading ? (
            <p role="status" className="portal-muted">{tr('جارٍ تحميل بيانات الحساب…', 'Loading account details…')}</p>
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

              <div className="reg-grid-3">
                <label className="form-field">
                  <span>{tr('تاريخ الميلاد *', 'Date of Birth *')}</span>
                  <input required type="date" max={new Date(Date.now() - 4 * 365 * 86400_000).toISOString().slice(0, 10)} min="1920-01-01" value={draft.dateOfBirth} onChange={(e) => setDraft((s) => ({ ...s, dateOfBirth: e.target.value }))} />
                </label>
                <label className="form-field">
                  <span>{tr('اللغة الأم *', 'Native Language *')}</span>
                  <input required list="cp-languages" maxLength={60} value={draft.nativeLanguage} onChange={(e) => setDraft((s) => ({ ...s, nativeLanguage: e.target.value }))} />
                  <datalist id="cp-languages">{nativeLanguageOptions(locale).map((l) => <option key={l} value={l} />)}</datalist>
                </label>
                <label className="form-field">
                  <span>{tr('الحالة الاجتماعية *', 'Marital Status *')}</span>
                  <select required value={draft.maritalStatus} onChange={(e) => setDraft((s) => ({ ...s, maritalStatus: e.target.value as MaritalStatusCode }))}>
                    {MARITAL_STATUS_OPTIONS.map((o) => <option key={o.code} value={o.code}>{isEn ? o.labelEn : o.labelAr}</option>)}
                  </select>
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

              <button type="submit" className="primary-button full-width" disabled={saving}>
                {saving ? <RefreshCw className="spin" size={16} /> : <CheckCircle2 size={16} />} {tr('حفظ البيانات والمتابعة للبوابة', 'Save & Continue to Portal')}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  )
}
