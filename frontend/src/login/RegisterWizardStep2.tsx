import { useMemo } from 'react'
import { ArrowLeft, ArrowRight, EyeOff, Heart, MessageCircle, RefreshCw, Send, Shield, ShieldCheck, User, UserMinus, UserPlus, UserRound } from 'lucide-react'
import TurnstileWidget from '../security/TurnstileWidget'
import { useLocale } from '../i18n'
import SearchableSelect, { type SelectOption } from './SearchableSelect'
import DateOfBirthPicker from './DateOfBirthPicker'
import {
  COUNTRY_LIST,
  MARITAL_STATUS_OPTIONS,
  maritalOptionLabel,
  nationalityOptions,
  nativeLanguageOptions,
  type MaritalStatusCode,
  type ProfileGender,
} from './profileOptions'
import type { RegisterFormState } from './RegisterWizard'

const MARITAL_ICONS: Record<MaritalStatusCode, typeof User> = {
  single: User,
  married: Heart,
  divorced: UserMinus,
  widowed: Shield,
  prefer_not_to_say: EyeOff,
}

type Props = {
  value: RegisterFormState
  onChange: (updater: (prev: RegisterFormState) => RegisterFormState) => void
  saving: boolean
  errorHelp: { text: string; hint: string } | null
  onBack: () => void
}

export default function RegisterWizardStep2({ value, onChange, saving, errorHelp, onBack }: Props) {
  const { locale, isEn, tr } = useLocale()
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

  return (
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
        <span>{tr('الجنس *', 'Gender *')}</span>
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
        <button type="button" className="secondary-button" onClick={onBack} disabled={saving}>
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
  )
}
