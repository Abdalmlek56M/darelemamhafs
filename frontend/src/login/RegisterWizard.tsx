import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, EyeOff, Heart, MessageCircle, RefreshCw, Send, Shield, ShieldCheck, User, UserMinus, UserPlus, UserRound } from 'lucide-react'
import PasswordField from '../components/common/PasswordField'
import TurnstileWidget from '../security/TurnstileWidget'
import { MIN_PASSWORD_LENGTH } from '../lib/passwordRules'
import { useLocale } from '../i18n'
import SearchableSelect, { type SelectOption } from './SearchableSelect'
import DateOfBirthPicker from './DateOfBirthPicker'
import {
  COUNTRY_LIST,
  MARITAL_STATUS_OPTIONS,
  maritalOptionLabel,
  nationalityOptions,
  nativeLanguageOptions,
  validateProfileStep,
  type MaritalStatusCode,
  type ProfileDraft,
  type ProfileGender,
} from './profileOptions'

const MARITAL_ICONS: Record<MaritalStatusCode, typeof User> = {
  single: User,
  married: Heart,
  divorced: UserMinus,
  widowed: Shield,
  prefer_not_to_say: EyeOff,
}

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

function passwordStrength(pw: string, isEn: boolean): { level: 0 | 1 | 2 | 3; label: string } {
  if (!pw) return { level: 0, label: '' }
  if (pw.length < MIN_PASSWORD_LENGTH) return { level: 1, label: isEn ? 'Too short' : 'قصيرة جدًا' }
  const variety = [/[a-z]/i.test(pw), /\d/.test(pw), /[^a-z0-9]/i.test(pw)].filter(Boolean).length
  if (pw.length >= 10 && variety >= 2) return { level: 3, label: isEn ? 'Strong' : 'قوية' }
  if (pw.length >= 6 && variety >= 1) return { level: 2, label: isEn ? 'Good' : 'جيدة' }
  return { level: 1, label: isEn ? 'Fair' : 'مقبولة' }
}

export default function RegisterWizard({ value, onChange, saving, errorHelp, setErrorHelp, onSubmit, googleSlot }: Props) {
  const { locale, isEn, tr } = useLocale()
  const [step, setStep] = useState<1 | 2>(1)
  const strength = passwordStrength(value.password, isEn)
  const NextIcon = isEn ? ArrowRight : ArrowLeft
  const BackIcon = isEn ? ArrowLeft : ArrowRight

  const countryItems = useMemo<SelectOption[]>(
    () => COUNTRY_LIST.map((c) => ({
      value: isEn ? c.en : c.ar,
      label: isEn ? c.en : c.ar,
      badge: c.flag,
      meta: c.dial,
    })),
    [isEn],
  )
  const nationalityItems = useMemo<SelectOption[]>(
    () => nationalityOptions(locale).map((n, idx) => ({
      value: n,
      label: n,
      badge: COUNTRY_LIST[idx]?.flag,
    })),
    [locale],
  )
  const languageItems = useMemo<SelectOption[]>(
    () => nativeLanguageOptions(locale).map((l) => ({ value: l, label: l })),
    [locale],
  )

  const validateStep1 = (): boolean => {
    setErrorHelp(null)
    if (value.firstName.trim().length < 2) {
      setErrorHelp({ text: tr('الاسم الأول مطلوب.', 'First name is required.'), hint: tr('اكتب اسمك الأول (حرفان على الأقل).', 'Enter your first name (at least 2 characters).') })
      return false
    }
    if (value.middleName.trim().length < 2) {
      setErrorHelp({ text: tr('الاسم الأوسط مطلوب.', 'Middle name is required.'), hint: tr('اكتب اسم الأب / الاسم الأوسط (حرفان على الأقل).', 'Enter your middle / father’s name (at least 2 characters).') })
      return false
    }
    if (value.lastName.trim().length < 2) {
      setErrorHelp({ text: tr('لقب العائلة مطلوب.', 'Family name is required.'), hint: tr('اكتب اسم أو لقب العائلة (حرفان على الأقل).', 'Enter your last / family name (at least 2 characters).') })
      return false
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.email.trim())) {
      setErrorHelp({ text: tr('البريد الإلكتروني غير صحيح.', 'Invalid email address.'), hint: tr('أدخل بريدًا إلكترونيًا صالحًا لتسجيل الدخول.', 'Enter a valid email address for signing in.') })
      return false
    }
    if (value.password.length < MIN_PASSWORD_LENGTH) {
      setErrorHelp({ text: tr('كلمة المرور قصيرة جدًا.', 'Password is too short.'), hint: tr(`يجب أن تكون كلمة المرور ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`) })
      return false
    }
    if (value.password !== value.confirmPassword) {
      setErrorHelp({ text: tr('تأكيد كلمة المرور غير مطابق.', 'Passwords do not match.'), hint: tr('أعد كتابة نفس كلمة المرور في الحقلين.', 'Enter the exact same password in both fields.') })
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
    const step2Err = validateProfileStep(value, locale)
    if (step2Err) {
      setErrorHelp(step2Err)
      return
    }
    onSubmit(event)
  }

  return (
    <form onSubmit={handleSubmit} className="auth-form reg-wizard" noValidate>
      <div className="reg-wizard-head">
        <h2>{tr('إنشاء حساب جديد', 'Create a New Account')}</h2>
        <div className="reg-stepper" aria-label={tr('خطوات إنشاء الحساب', 'Registration steps')}>
          <button type="button" className={`reg-step ${step === 1 ? 'is-active' : 'is-done'}`} onClick={() => { setErrorHelp(null); setStep(1) }}>
            <span className="reg-step-num">{step > 1 ? <Check size={14} /> : '1'}</span>
            <span>{tr('بيانات الحساب', 'Account Info')}</span>
          </button>
          <span className={`reg-step-line ${step === 2 ? 'is-done' : ''}`} aria-hidden="true" />
          <button type="button" className={`reg-step ${step === 2 ? 'is-active' : ''}`} onClick={goNext}>
            <span className="reg-step-num">2</span>
            <span>{tr('الشخصية والتواصل', 'Personal & Contact')}</span>
          </button>
        </div>
      </div>

      {step === 1 ? (
        <div className="reg-step-body">
          <div className="reg-type-switch" role="radiogroup" aria-label={tr('نوع الحساب', 'Account Type')}>
            <button
              type="button"
              role="radio"
              aria-checked={value.accountType === 'student'}
              className={value.accountType === 'student' ? 'is-on' : ''}
              onClick={() => onChange((s) => ({ ...s, accountType: 'student' }))}
            >
              {tr('طالب / طالبة', 'Student')}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={value.accountType === 'guardian'}
              className={value.accountType === 'guardian' ? 'is-on' : ''}
              onClick={() => onChange((s) => ({ ...s, accountType: 'guardian' }))}
            >
              {tr('ولي أمر', 'Guardian')}
            </button>
          </div>

          <div className="reg-grid-3">
            <label className="form-field">
              <span>{tr('الاسم الأول *', 'First Name *')}</span>
              <input
                required
                minLength={2}
                maxLength={80}
                autoComplete="given-name"
                placeholder={tr('مثال: أحمد', 'e.g. Ahmad')}
                value={value.firstName}
                onChange={(e) => onChange((s) => ({ ...s, firstName: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>{tr('الاسم الأوسط *', 'Middle Name *')}</span>
              <input
                required
                minLength={2}
                maxLength={80}
                autoComplete="additional-name"
                placeholder={tr('مثال: محمود', 'e.g. Mahmoud')}
                value={value.middleName}
                onChange={(e) => onChange((s) => ({ ...s, middleName: e.target.value }))}
              />
            </label>
            <label className="form-field">
              <span>{tr('لقب العائلة *', 'Last Name *')}</span>
              <input
                required
                minLength={2}
                maxLength={80}
                autoComplete="family-name"
                placeholder={tr('مثال: الشافعي', 'e.g. Al-Shafei')}
                value={value.lastName}
                onChange={(e) => onChange((s) => ({ ...s, lastName: e.target.value }))}
              />
            </label>
          </div>

          <label className="form-field">
            <span>{tr('البريد الإلكتروني *', 'Email Address *')}</span>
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
                label={tr(`كلمة المرور (${MIN_PASSWORD_LENGTH} أحرف على الأقل) *`, `Password (min ${MIN_PASSWORD_LENGTH} chars) *`)}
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
              label={tr('تأكيد كلمة المرور *', 'Confirm Password *')}
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
              value={value.confirmPassword}
              onChange={(e) => onChange((s) => ({ ...s, confirmPassword: e.target.value }))}
            />
          </div>

          {errorHelp && <div className="login-error" role="alert"><strong>{errorHelp.text}</strong><span>{errorHelp.hint}</span></div>}

          <button className="primary-button full-width" type="button" onClick={goNext}>
            <span>{tr('التالي: البيانات الشخصية والتواصل', 'Next: Personal & Contact Details')}</span>
            <NextIcon size={16} />
          </button>

          {googleSlot}
        </div>
      ) : (
        <div className="reg-step-body">
          <div className="reg-grid-2">
            <div className="form-field">
              <span>{tr('بلد الإقامة *', 'Country of Residence *')}</span>
              <SearchableSelect
                required
                options={countryItems}
                placeholder={tr('اختر أو اكتب البلد', 'Select or type country')}
                ariaLabel={tr('بلد الإقامة', 'Country of Residence')}
                value={value.country}
                onChange={(next, opt) => onChange((s) => ({
                  ...s,
                  country: next,
                  ...(opt?.meta && !s.phone.trim() ? { phone: opt.meta } : {}),
                }))}
              />
            </div>
            <div className="form-field">
              <span>{tr('الجنسية *', 'Nationality *')}</span>
              <SearchableSelect
                required
                options={nationalityItems}
                placeholder={tr('اختر أو اكتب الجنسية', 'Select or type nationality')}
                ariaLabel={tr('الجنسية', 'Nationality')}
                value={value.nationality}
                onChange={(next) => onChange((s) => ({ ...s, nationality: next }))}
              />
            </div>
          </div>

          <div className="form-field">
            <span>{tr('تاريخ الميلاد *', 'Date of Birth *')}</span>
            <DateOfBirthPicker
              value={value.dateOfBirth}
              onChange={(next) => onChange((s) => ({ ...s, dateOfBirth: next }))}
            />
          </div>

          <div className="form-field">
            <span>{tr('الجنس', 'Gender')}</span>
            <div className="gender-icon-grid" role="radiogroup" aria-label={tr('الجنس', 'Gender')}>
              {([
                ['male', tr('ذكر', 'Male'), User],
                ['female', tr('أنثى', 'Female'), UserRound],
              ] as const).map(([code, label, Icon]) => {
                const active = (value.gender ?? '') === code
                return (
                  <button
                    key={code}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`choice-icon-btn${active ? ' is-on' : ''}`}
                    onClick={() => onChange((s) => ({ ...s, gender: code as ProfileGender }))}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="form-field">
            <span>{tr('الحالة الاجتماعية *', 'Marital Status *')}</span>
            <div className="marital-icon-grid" role="radiogroup" aria-label={tr('الحالة الاجتماعية', 'Marital Status')}>
              {MARITAL_STATUS_OPTIONS.map((o) => {
                const Icon = MARITAL_ICONS[o.code]
                const active = value.maritalStatus === o.code
                return (
                  <button
                    key={o.code}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`choice-icon-btn${active ? ' is-on' : ''}`}
                    onClick={() => onChange((s) => ({ ...s, maritalStatus: o.code }))}
                  >
                    <Icon size={15} aria-hidden="true" />
                    <span>{maritalOptionLabel(o, value.gender ?? '', locale)}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="form-field">
            <span>{tr('اللغة الأم *', 'Native Language *')}</span>
            <SearchableSelect
              required
              maxLength={60}
              options={languageItems}
              placeholder={tr('مثال: العربية', 'e.g. English / Arabic')}
              ariaLabel={tr('اللغة الأم', 'Native Language')}
              value={value.nativeLanguage}
              onChange={(next) => onChange((s) => ({ ...s, nativeLanguage: next }))}
            />
          </div>

          <label className="form-field">
            <span>{tr('رقم الموبايل (مع كود الدولة) *', 'Mobile Number (with country code) *')}</span>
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
              <strong><MessageCircle size={15} /> {tr('أؤكّد أن هذا الرقم عليه واتساب', 'I confirm this number is active on WhatsApp')}</strong>
              <small>{tr('نستخدمه للتواصل المباشر وتنبيهات الحلقات والمواعيد.', 'Used for direct academy communication and circle reminders.')}</small>
            </span>
          </label>

          {!value.isWhatsappConfirmed && (
            <label className="form-field">
              <span>{tr('رقم الواتساب للتواصل (مطلوب) *', 'WhatsApp Contact Number (Required) *')}</span>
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
            <span><Send size={13} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 4 }} /> {tr('رقم أو يوزر تليجرام (اختياري)', 'Telegram Username or Phone (Optional)')}</span>
            <input
              type="text"
              dir="ltr"
              maxLength={80}
              placeholder={tr('@username أو +2010...', '@username or +2010...')}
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
              <BackIcon size={16} /> {tr('السابق', 'Back')}
            </button>
            <button className="primary-button" type="submit" disabled={saving}>
              {saving ? <RefreshCw className="spin" size={16} /> : <UserPlus size={16} />} {tr('إنشاء الحساب والدخول', 'Create Account & Enter')}
            </button>
          </div>

          <p className="auth-password-help">
            <ShieldCheck size={14} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 4 }} />
            {tr('بياناتك محمية وتُستخدم فقط للتواصل وتنظيم الحلقات داخل الدار.', 'Your information is protected and used solely for academy coordination.')}
          </p>
        </div>
      )}
    </form>
  )
}
