import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, MessageCircle, RefreshCw, Send, ShieldCheck, UserPlus } from 'lucide-react'
import PasswordField from '../components/common/PasswordField'
import TurnstileWidget from '../security/TurnstileWidget'
import { MIN_PASSWORD_LENGTH } from '../lib/passwordRules'
import {
  COUNTRIES_AR,
  MARITAL_STATUS_OPTIONS,
  NATIONALITIES_AR,
  NATIVE_LANGUAGES_AR,
  validateProfileStep,
  type MaritalStatusCode,
  type ProfileDraft,
} from './profileOptions'

export type RegisterFormState = ProfileDraft & {
  email: string
  password: string
  confirmPassword: string
  accountType: 'student' | 'guardian'
  turnstileToken?: string
}

type Props = {
  value: RegisterFormState
  onChange: (updater: (prev: RegisterFormState) => RegisterFormState) => void
  saving: boolean
  errorHelp: { text: string; hint: string } | null
  setErrorHelp: (err: { text: string; hint: string } | null) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  googleSlot?: ReactNode
}

function passwordStrength(pw: string): { level: 0 | 1 | 2 | 3; label: string } {
  if (!pw) return { level: 0, label: '' }
  if (pw.length < MIN_PASSWORD_LENGTH) return { level: 1, label: 'قصيرة جدًا' }
  const variety = [/[a-z]/i.test(pw), /\d/.test(pw), /[^a-z0-9]/i.test(pw)].filter(Boolean).length
  if (pw.length >= 10 && variety >= 2) return { level: 3, label: 'قوية' }
  if (pw.length >= 6 && variety >= 1) return { level: 2, label: 'جيدة' }
  return { level: 1, label: 'مقبولة' }
}

export default function RegisterWizard({ value, onChange, saving, errorHelp, setErrorHelp, onSubmit, googleSlot }: Props) {
  const [step, setStep] = useState<1 | 2>(1)
  const strength = passwordStrength(value.password)

  const validateStep1 = (): boolean => {
    setErrorHelp(null)
    if (value.firstName.trim().length < 2) {
      setErrorHelp({ text: 'الاسم الأول مطلوب.', hint: 'اكتب اسمك الأول (حرفان على الأقل).' })
      return false
    }
    if (value.middleName.trim().length < 2) {
      setErrorHelp({ text: 'الاسم الأوسط مطلوب.', hint: 'اكتب اسم الأب / الاسم الأوسط (حرفان على الأقل).' })
      return false
    }
    if (value.lastName.trim().length < 2) {
      setErrorHelp({ text: 'لقب العائلة مطلوب.', hint: 'اكتب اسم أو لقب العائلة (حرفان على الأقل).' })
      return false
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.email.trim())) {
      setErrorHelp({ text: 'البريد الإلكتروني غير صحيح.', hint: 'أدخل بريدًا إلكترونيًا صالحًا لتسجيل الدخول.' })
      return false
    }
    if (value.password.length < MIN_PASSWORD_LENGTH) {
      setErrorHelp({ text: 'كلمة المرور قصيرة جدًا.', hint: `يجب أن تكون كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل.` })
      return false
    }
    if (value.password !== value.confirmPassword) {
      setErrorHelp({ text: 'تأكيد كلمة المرور غير مطابق.', hint: 'أعد كتابة نفس كلمة المرور في الحقلين.' })
      return false
    }
    return true
  }

  const goNext = () => {
    if (validateStep1()) setStep(2)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step === 1) {
      goNext()
      return
    }
    if (!validateStep1()) {
      setStep(1)
      return
    }
    const step2Err = validateProfileStep(value)
    if (step2Err) {
      setErrorHelp(step2Err)
      return
    }
    onSubmit(event)
  }

  return (
    <form onSubmit={handleSubmit} className="auth-form reg-wizard" noValidate>
      <div className="reg-wizard-head">
        <h2>إنشاء حساب جديد</h2>
        <div className="reg-stepper" aria-label="خطوات إنشاء الحساب">
          <button type="button" className={`reg-step ${step === 1 ? 'is-active' : 'is-done'}`} onClick={() => { setErrorHelp(null); setStep(1) }}>
            <span className="reg-step-num">{step > 1 ? <Check size={14} /> : '1'}</span>
            <span>بيانات الحساب</span>
          </button>
          <span className={`reg-step-line ${step === 2 ? 'is-done' : ''}`} aria-hidden="true" />
          <button type="button" className={`reg-step ${step === 2 ? 'is-active' : ''}`} onClick={goNext}>
            <span className="reg-step-num">2</span>
            <span>الشخصية والتواصل</span>
          </button>
        </div>
      </div>

      {step === 1 ? (
        <div className="reg-step-body">
          <div className="reg-type-switch" role="radiogroup" aria-label="نوع الحساب">
            <button
              type="button"
              role="radio"
              aria-checked={value.accountType === 'student'}
              className={value.accountType === 'student' ? 'is-on' : ''}
              onClick={() => onChange((s) => ({ ...s, accountType: 'student' }))}
            >
              طالب / طالبة
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={value.accountType === 'guardian'}
              className={value.accountType === 'guardian' ? 'is-on' : ''}
              onClick={() => onChange((s) => ({ ...s, accountType: 'guardian' }))}
            >
              ولي أمر
            </button>
          </div>

          <div className="reg-grid-3">
            <label className="form-field">
              <span>الاسم الأول *</span>
              <input
                required
                minLength={2}
                maxLength={80}
                autoComplete="given-name"
                placeholder="مثال: أحمد"
                value={value.firstName}
                onChange={(e) => onChange((s) => ({ ...s, firstName: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>الاسم الأوسط *</span>
              <input
                required
                minLength={2}
                maxLength={80}
                autoComplete="additional-name"
                placeholder="مثال: محمود"
                value={value.middleName}
                onChange={(e) => onChange((s) => ({ ...s, middleName: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>لقب العائلة *</span>
              <input
                required
                minLength={2}
                maxLength={80}
                autoComplete="family-name"
                placeholder="مثال: الشافعي"
                value={value.lastName}
                onChange={(e) => onChange((s) => ({ ...s, lastName: e.target.value }))}
              />
            </label>
          </div>

          <label className="form-field">
            <span>البريد الإلكتروني *</span>
            <input
              required
              type="email"
              dir="ltr"
              maxLength={200}
              autoComplete="email"
              placeholder="name@example.com"
              value={value.email}
              onChange={(e) => onChange((s) => ({ ...s, email: e.target.value }))}
            />
          </label>

          <div className="reg-grid-2">
            <div>
              <PasswordField
                label={`كلمة المرور (${MIN_PASSWORD_LENGTH} أحرف على الأقل) *`}
                required
                minLength={MIN_PASSWORD_LENGTH}
                autoComplete="new-password"
                value={value.password}
                onChange={(e) => onChange((s) => ({ ...s, password: e.target.value }))}
              />
              {strength.level > 0 && (
                <div className={`pw-strength level-${strength.level}`} aria-live="polite">
                  <span className="pw-bars"><i /><i /><i /></span>
                  <small>{strength.label}</small>
                </div>
              )}
            </div>
            <PasswordField
              label="تأكيد كلمة المرور *"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={value.confirmPassword}
              onChange={(e) => onChange((s) => ({ ...s, confirmPassword: e.target.value }))}
            />
          </div>

          {errorHelp && <div className="login-error" role="alert"><strong>{errorHelp.text}</strong><span>{errorHelp.hint}</span></div>}

          <button className="primary-button full-width" type="button" onClick={goNext}>
            <span>التالي: البيانات الشخصية والتواصل</span>
            <ArrowLeft size={16} />
          </button>

          {googleSlot}
        </div>
      ) : (
        <div className="reg-step-body">
          <div className="reg-grid-2">
            <label className="form-field">
              <span>بلد الإقامة *</span>
              <input
                required
                list="dar-countries-list"
                maxLength={80}
                placeholder="اختر أو اكتب البلد"
                value={value.country}
                onChange={(e) => onChange((s) => ({ ...s, country: e.target.value }))}
              />
              <datalist id="dar-countries-list">
                {COUNTRIES_AR.map((c) => <option key={c} value={c} />)}
              </datalist>
            </label>
            <label className="form-field">
              <span>الجنسية *</span>
              <input
                required
                list="dar-nationalities-list"
                maxLength={80}
                placeholder="اختر أو اكتب الجنسية"
                value={value.nationality}
                onChange={(e) => onChange((s) => ({ ...s, nationality: e.target.value }))}
              />
              <datalist id="dar-nationalities-list">
                {NATIONALITIES_AR.map((n) => <option key={n} value={n} />)}
              </datalist>
            </label>
          </div>

          <div className="reg-grid-2">
            <label className="form-field">
              <span>تاريخ الميلاد *</span>
              <input
                required
                type="date"
                max={new Date(Date.now() - 4 * 365 * 86400_000).toISOString().slice(0, 10)}
                min="1920-01-01"
                value={value.dateOfBirth}
                onChange={(e) => onChange((s) => ({ ...s, dateOfBirth: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>الحالة الاجتماعية *</span>
              <select
                required
                value={value.maritalStatus}
                onChange={(e) => onChange((s) => ({ ...s, maritalStatus: e.target.value as MaritalStatusCode }))}
              >
                {MARITAL_STATUS_OPTIONS.map((o) => (
                  <option key={o.code} value={o.code}>{o.labelAr}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="form-field">
            <span>اللغة الأم *</span>
            <input
              required
              list="dar-languages-list"
              maxLength={60}
              placeholder="مثال: العربية"
              value={value.nativeLanguage}
              onChange={(e) => onChange((s) => ({ ...s, nativeLanguage: e.target.value }))}
            />
            <datalist id="dar-languages-list">
              {NATIVE_LANGUAGES_AR.map((l) => <option key={l} value={l} />)}
            </datalist>
          </label>

          <label className="form-field">
            <span>رقم الموبايل (مع كود الدولة) *</span>
            <input
              required
              type="tel"
              dir="ltr"
              maxLength={30}
              autoComplete="tel"
              placeholder="+201012345678"
              value={value.phone}
              onChange={(e) => onChange((s) => ({ ...s, phone: e.target.value }))}
            />
          </label>

          <label className="wa-confirm-box">
            <input
              type="checkbox"
              checked={value.isWhatsappConfirmed}
              onChange={(e) => onChange((s) => ({ ...s, isWhatsappConfirmed: e.target.checked }))}
            />
            <span className="wa-confirm-copy">
              <strong><MessageCircle size={15} /> أؤكّد أن هذا الرقم عليه واتساب</strong>
              <small>نستخدمه للتواصل المباشر وتنبيهات الحلقات والمواعيد.</small>
            </span>
          </label>

          {!value.isWhatsappConfirmed && (
            <label className="form-field">
              <span>رقم الواتساب للتواصل (مطلوب) *</span>
              <input
                required
                type="tel"
                dir="ltr"
                maxLength={30}
                placeholder="+201012345678"
                value={value.whatsappPhone}
                onChange={(e) => onChange((s) => ({ ...s, whatsappPhone: e.target.value }))}
              />
            </label>
          )}

          <label className="form-field">
            <span><Send size={13} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 4 }} /> رقم أو يوزر تليجرام (اختياري)</span>
            <input
              type="text"
              dir="ltr"
              maxLength={80}
              placeholder="@username أو +2010..."
              value={value.telegramHandle}
              onChange={(e) => onChange((s) => ({ ...s, telegramHandle: e.target.value }))}
            />
          </label>

          <TurnstileWidget
            configUrl="/api/auth/config"
            onToken={(token) => onChange((s) => ({ ...s, turnstileToken: token ?? undefined }))}
            onStatus={() => {}}
          />

          {errorHelp && <div className="login-error" role="alert"><strong>{errorHelp.text}</strong><span>{errorHelp.hint}</span></div>}

          <div className="reg-actions-row">
            <button type="button" className="secondary-button" onClick={() => { setErrorHelp(null); setStep(1) }} disabled={saving}>
              <ArrowRight size={16} /> السابق
            </button>
            <button className="primary-button" type="submit" disabled={saving}>
              {saving ? <RefreshCw className="spin" size={16} /> : <UserPlus size={16} />} إنشاء الحساب والدخول
            </button>
          </div>

          <p className="auth-password-help">
            <ShieldCheck size={14} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 4 }} />
            بياناتك محمية وتُستخدم فقط للتواصل وتنظيم الحلقات داخل الدار.
          </p>
        </div>
      )}
    </form>
  )
}
