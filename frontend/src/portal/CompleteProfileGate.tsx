import { useEffect, useState, type FormEvent } from 'react'
import { BookOpen, CheckCircle2, LogOut, MessageCircle, RefreshCw, Send } from 'lucide-react'
import { request } from '../services/apiClient'
import ThemeToggle from '../components/common/ThemeToggle'
import {
  COUNTRIES_AR,
  MARITAL_STATUS_OPTIONS,
  NATIONALITIES_AR,
  NATIVE_LANGUAGES_AR,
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
  const [draft, setDraft] = useState<ProfileDraft>(emptyProfileDraft)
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
      setError({ text: 'الاسم الأول مطلوب.', hint: 'اكتب اسمك الأول (حرفان على الأقل).' })
      return
    }
    if (draft.middleName.trim().length < 2) {
      setError({ text: 'الاسم الأوسط مطلوب.', hint: 'اكتب الاسم الأوسط (حرفان على الأقل).' })
      return
    }
    if (draft.lastName.trim().length < 2) {
      setError({ text: 'لقب العائلة مطلوب.', hint: 'اكتب لقب العائلة (حرفان على الأقل).' })
      return
    }
    const err = validateProfileStep(draft)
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
        text: e instanceof Error && e.message ? e.message : 'تعذّر حفظ البيانات.',
        hint: 'تأكد من صحة الحقول المطلوبة وحاول مرة أخرى.',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="portal-page" dir="rtl">
      <header className="portal-top">
        <span className="portal-mark" aria-hidden="true"><BookOpen size={22} /></span>
        <div>
          <small>دار الإمام حفص للقرآن والتجويد</small>
          <h1>استكمال بيانات الحساب</h1>
        </div>
        <ThemeToggle className="portal-icon" />
        <button type="button" className="portal-icon" aria-label="تسجيل الخروج" title="تسجيل الخروج" onClick={onLogout}>
          <LogOut size={20} />
        </button>
      </header>

      <main className="portal-main">
        <section className="portal-card complete-profile-card">
          <div className="complete-profile-intro">
            <span className="eyebrow">خطوة أخيرة لمرة واحدة</span>
            <h2>أكمل ملفك الشخصي للانضمام إلى حلقات الدار</h2>
            <p className="portal-muted">
              مرحبًا بك{email ? ` (${email})` : ''}! نحتاج هذه البيانات الأساسية لمتابعة حضورك والتواصل معك عبر واتساب.
            </p>
          </div>

          {loading ? (
            <p role="status" className="portal-muted">جارٍ تحميل بيانات الحساب…</p>
          ) : (
            <form onSubmit={(e) => void submit(e)} className="auth-form reg-wizard" noValidate>
              <div className="reg-grid-3">
                <label className="form-field">
                  <span>الاسم الأول *</span>
                  <input required minLength={2} maxLength={80} placeholder="مثال: أحمد" value={draft.firstName} onChange={(e) => setDraft((s) => ({ ...s, firstName: e.target.value }))} />
                </label>
                <label className="form-field">
                  <span>الاسم الأوسط *</span>
                  <input required minLength={2} maxLength={80} placeholder="مثال: محمود" value={draft.middleName} onChange={(e) => setDraft((s) => ({ ...s, middleName: e.target.value }))} />
                </label>
                <label className="form-field">
                  <span>لقب العائلة *</span>
                  <input required minLength={2} maxLength={80} placeholder="مثال: الشافعي" value={draft.lastName} onChange={(e) => setDraft((s) => ({ ...s, lastName: e.target.value }))} />
                </label>
              </div>

              <div className="reg-grid-2">
                <label className="form-field">
                  <span>بلد الإقامة *</span>
                  <input required list="cp-countries" maxLength={80} placeholder="اختر أو اكتب البلد" value={draft.country} onChange={(e) => setDraft((s) => ({ ...s, country: e.target.value }))} />
                  <datalist id="cp-countries">{COUNTRIES_AR.map((c) => <option key={c} value={c} />)}</datalist>
                </label>
                <label className="form-field">
                  <span>الجنسية *</span>
                  <input required list="cp-nationalities" maxLength={80} placeholder="اختر أو اكتب الجنسية" value={draft.nationality} onChange={(e) => setDraft((s) => ({ ...s, nationality: e.target.value }))} />
                  <datalist id="cp-nationalities">{NATIONALITIES_AR.map((n) => <option key={n} value={n} />)}</datalist>
                </label>
              </div>

              <div className="reg-grid-3">
                <label className="form-field">
                  <span>تاريخ الميلاد *</span>
                  <input required type="date" max={new Date(Date.now() - 4 * 365 * 86400_000).toISOString().slice(0, 10)} min="1920-01-01" value={draft.dateOfBirth} onChange={(e) => setDraft((s) => ({ ...s, dateOfBirth: e.target.value }))} />
                </label>
                <label className="form-field">
                  <span>اللغة الأم *</span>
                  <input required list="cp-languages" maxLength={60} value={draft.nativeLanguage} onChange={(e) => setDraft((s) => ({ ...s, nativeLanguage: e.target.value }))} />
                  <datalist id="cp-languages">{NATIVE_LANGUAGES_AR.map((l) => <option key={l} value={l} />)}</datalist>
                </label>
                <label className="form-field">
                  <span>الحالة الاجتماعية *</span>
                  <select required value={draft.maritalStatus} onChange={(e) => setDraft((s) => ({ ...s, maritalStatus: e.target.value as MaritalStatusCode }))}>
                    {MARITAL_STATUS_OPTIONS.map((o) => <option key={o.code} value={o.code}>{o.labelAr}</option>)}
                  </select>
                </label>
              </div>

              <label className="form-field">
                <span>رقم الموبايل (مع كود الدولة) *</span>
                <input required type="tel" dir="ltr" maxLength={30} placeholder="+201012345678" value={draft.phone} onChange={(e) => setDraft((s) => ({ ...s, phone: e.target.value }))} />
              </label>

              <label className="wa-confirm-box">
                <input type="checkbox" checked={draft.isWhatsappConfirmed} onChange={(e) => setDraft((s) => ({ ...s, isWhatsappConfirmed: e.target.checked }))} />
                <span className="wa-confirm-copy">
                  <strong><MessageCircle size={15} /> أؤكّد أن هذا الرقم عليه واتساب</strong>
                  <small>نستخدمه للتواصل المباشر وتنبيهات الحلقات.</small>
                </span>
              </label>

              {!draft.isWhatsappConfirmed && (
                <label className="form-field">
                  <span>رقم الواتساب للتواصل (مطلوب) *</span>
                  <input required type="tel" dir="ltr" maxLength={30} placeholder="+201012345678" value={draft.whatsappPhone} onChange={(e) => setDraft((s) => ({ ...s, whatsappPhone: e.target.value }))} />
                </label>
              )}

              <label className="form-field">
                <span><Send size={13} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 4 }} /> رقم أو يوزر تليجرام (اختياري)</span>
                <input type="text" dir="ltr" maxLength={80} placeholder="@username أو +2010..." value={draft.telegramHandle} onChange={(e) => setDraft((s) => ({ ...s, telegramHandle: e.target.value }))} />
              </label>

              {error && <div className="login-error" role="alert"><strong>{error.text}</strong><span>{error.hint}</span></div>}

              <button type="submit" className="primary-button full-width" disabled={saving}>
                {saving ? <RefreshCw className="spin" size={16} /> : <CheckCircle2 size={16} />} حفظ البيانات والمتابعة للبوابة
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  )
}
