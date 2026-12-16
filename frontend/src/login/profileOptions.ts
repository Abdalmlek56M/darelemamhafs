import { getLocale, type Locale } from '../i18n'

export type MaritalStatusCode = 'single' | 'married' | 'divorced' | 'widowed' | 'prefer_not_to_say'
export type ProfileGender = '' | 'male' | 'female'

export const MARITAL_STATUS_OPTIONS: readonly {
  code: MaritalStatusCode
  labelAr: string
  labelMaleAr: string
  labelFemaleAr: string
  labelEn: string
}[] = [
  { code: 'single', labelAr: 'أعزب / عزباء', labelMaleAr: 'أعزب', labelFemaleAr: 'عزباء', labelEn: 'Single' },
  { code: 'married', labelAr: 'متزوج / متزوجة', labelMaleAr: 'متزوج', labelFemaleAr: 'متزوجة', labelEn: 'Married' },
  { code: 'divorced', labelAr: 'مطلق / مطلقة', labelMaleAr: 'مطلق', labelFemaleAr: 'مطلقة', labelEn: 'Divorced' },
  { code: 'widowed', labelAr: 'أرمل / أرملة', labelMaleAr: 'أرمل', labelFemaleAr: 'أرملة', labelEn: 'Widowed' },
  { code: 'prefer_not_to_say', labelAr: 'أفضّل عدم التحديد', labelMaleAr: 'أفضّل عدم التحديد', labelFemaleAr: 'أفضّل عدم التحديد', labelEn: 'Prefer not to say' },
]

export function maritalOptionLabel(
  option: (typeof MARITAL_STATUS_OPTIONS)[number],
  gender: ProfileGender,
  locale: Locale = getLocale(),
): string {
  if (locale === 'en') return option.labelEn
  if (gender === 'male') return option.labelMaleAr
  if (gender === 'female') return option.labelFemaleAr
  return option.labelAr
}

export type CountryMeta = { ar: string; en: string; flag: string; dial: string }

export const COUNTRY_LIST: readonly CountryMeta[] = [
  { ar: 'مصر', en: 'Egypt', flag: '🇪🇬', dial: '+20' },
  { ar: 'السعودية', en: 'Saudi Arabia', flag: '🇸🇦', dial: '+966' },
  { ar: 'الإمارات', en: 'United Arab Emirates', flag: '🇦🇪', dial: '+971' },
  { ar: 'الكويت', en: 'Kuwait', flag: '🇰🇼', dial: '+965' },
  { ar: 'قطر', en: 'Qatar', flag: '🇶🇦', dial: '+974' },
  { ar: 'البحرين', en: 'Bahrain', flag: '🇧🇭', dial: '+973' },
  { ar: 'عُمان', en: 'Oman', flag: '🇴🇲', dial: '+968' },
  { ar: 'الأردن', en: 'Jordan', flag: '🇯🇴', dial: '+962' },
  { ar: 'فلسطين', en: 'Palestine', flag: '🇵🇸', dial: '+970' },
  { ar: 'لبنان', en: 'Lebanon', flag: '🇱🇧', dial: '+961' },
  { ar: 'سوريا', en: 'Syria', flag: '🇸🇾', dial: '+963' },
  { ar: 'العراق', en: 'Iraq', flag: '🇮🇶', dial: '+964' },
  { ar: 'اليمن', en: 'Yemen', flag: '🇾🇪', dial: '+967' },
  { ar: 'السودان', en: 'Sudan', flag: '🇸🇩', dial: '+249' },
  { ar: 'ليبيا', en: 'Libya', flag: '🇱🇾', dial: '+218' },
  { ar: 'تونس', en: 'Tunisia', flag: '🇹🇳', dial: '+216' },
  { ar: 'الجزائر', en: 'Algeria', flag: '🇩🇿', dial: '+213' },
  { ar: 'المغرب', en: 'Morocco', flag: '🇲🇦', dial: '+212' },
  { ar: 'موريتانيا', en: 'Mauritania', flag: '🇲🇷', dial: '+222' },
  { ar: 'الصومال', en: 'Somalia', flag: '🇸🇴', dial: '+252' },
  { ar: 'جيبوتي', en: 'Djibouti', flag: '🇩🇯', dial: '+253' },
  { ar: 'جزر القمر', en: 'Comoros', flag: '🇰🇲', dial: '+269' },
  { ar: 'تركيا', en: 'Turkey', flag: '🇹🇷', dial: '+90' },
  { ar: 'ماليزيا', en: 'Malaysia', flag: '🇲🇾', dial: '+60' },
  { ar: 'إندونيسيا', en: 'Indonesia', flag: '🇮🇩', dial: '+62' },
  { ar: 'باكستان', en: 'Pakistan', flag: '🇵🇰', dial: '+92' },
  { ar: 'الهند', en: 'India', flag: '🇮🇳', dial: '+91' },
  { ar: 'المملكة المتحدة', en: 'United Kingdom', flag: '🇬🇧', dial: '+44' },
  { ar: 'الولايات المتحدة', en: 'United States', flag: '🇺🇸', dial: '+1' },
  { ar: 'كندا', en: 'Canada', flag: '🇨🇦', dial: '+1' },
  { ar: 'ألمانيا', en: 'Germany', flag: '🇩🇪', dial: '+49' },
  { ar: 'فرنسا', en: 'France', flag: '🇫🇷', dial: '+33' },
  { ar: 'هولندا', en: 'Netherlands', flag: '🇳🇱', dial: '+31' },
  { ar: 'السويد', en: 'Sweden', flag: '🇸🇪', dial: '+46' },
  { ar: 'أستراليا', en: 'Australia', flag: '🇦🇺', dial: '+61' },
]

export const COUNTRIES_AR: readonly string[] = COUNTRY_LIST.map((c) => c.ar)
export const COUNTRIES_EN: readonly string[] = COUNTRY_LIST.map((c) => c.en)

export const NATIONALITIES_AR: readonly string[] = [
  'مصري / مصرية', 'سعودي / سعودية', 'إماراتي / إماراتية', 'كويتي / كويتية',
  'قطري / قطرية', 'بحريني / بحرينية', 'عُماني / عُمانية', 'أردني / أردنية',
  'فلسطيني / فلسطينية', 'لبناني / لبنانية', 'سوري / سورية', 'عراقي / عراقية',
  'يمني / يمنية', 'سوداني / سودانية', 'ليبي / ليبية', 'تونسي / تونسية',
  'جزائري / جزائرية', 'مغربي / مغربية', 'موريتاني / موريتانية', 'صومالي / صومالية',
  'تركي / تركية', 'ماليزي / ماليزية', 'إندونيسي / إندونيسية', 'باكستاني / باكستانية',
  'هندي / هندية', 'بريطاني / بريطانية', 'أمريكي / أمريكية', 'كندي / كندية',
  'ألماني / ألمانية', 'فرنسي / فرنسية',
]

export const NATIONALITIES_EN: readonly string[] = [
  'Egyptian', 'Saudi', 'Emirati', 'Kuwaiti', 'Qatari', 'Bahraini', 'Omani', 'Jordanian',
  'Palestinian', 'Lebanese', 'Syrian', 'Iraqi', 'Yemeni', 'Sudanese', 'Libyan', 'Tunisian',
  'Algerian', 'Moroccan', 'Mauritanian', 'Somali', 'Turkish', 'Malaysian', 'Indonesian',
  'Pakistani', 'Indian', 'British', 'American', 'Canadian', 'German', 'French',
]

export const NATIVE_LANGUAGES_AR: readonly string[] = [
  'العربية', 'الإنجليزية', 'الفرنسية', 'الأردية', 'التركية', 'الإندونيسية',
  'الملايوية', 'الألمانية', 'الإسبانية', 'البنغالية', 'الفارسية', 'الروسية',
]

export const NATIVE_LANGUAGES_EN: readonly string[] = [
  'Arabic', 'English', 'French', 'Urdu', 'Turkish', 'Indonesian',
  'Malay', 'German', 'Spanish', 'Bengali', 'Persian', 'Russian',
]

export const countryOptions = (locale: Locale = getLocale()): readonly string[] =>
  locale === 'en' ? COUNTRIES_EN : COUNTRIES_AR

export const nationalityOptions = (locale: Locale = getLocale()): readonly string[] =>
  locale === 'en' ? NATIONALITIES_EN : NATIONALITIES_AR

export const nativeLanguageOptions = (locale: Locale = getLocale()): readonly string[] =>
  locale === 'en' ? NATIVE_LANGUAGES_EN : NATIVE_LANGUAGES_AR

export function maritalStatusLabel(code: string | null | undefined, locale: Locale = getLocale()): string {
  const found = MARITAL_STATUS_OPTIONS.find((o) => o.code === code)
  return found ? (locale === 'en' ? found.labelEn : found.labelAr) : code || '—'
}

export type ProfileDraft = {
  firstName: string
  middleName: string
  lastName: string
  gender?: ProfileGender
  country: string
  nationality: string
  dateOfBirth: string
  phone: string
  isWhatsappConfirmed: boolean
  whatsappPhone: string
  telegramHandle: string
  nativeLanguage: string
  maritalStatus: MaritalStatusCode
}

export const emptyProfileDraft = (locale: Locale = getLocale()): ProfileDraft => ({
  firstName: '',
  middleName: '',
  lastName: '',
  gender: '',
  country: '',
  nationality: '',
  dateOfBirth: '',
  phone: '',
  isWhatsappConfirmed: true,
  whatsappPhone: '',
  telegramHandle: '',
  nativeLanguage: locale === 'en' ? 'English' : 'العربية',
  maritalStatus: 'single',
})

export function birthDateRange(now = new Date()) {
  const iso = (years: number) => {
    const y = now.getUTCFullYear() - years, m = now.getUTCMonth()
    const d = Math.min(now.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate())
    return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10)
  }
  return { min: iso(110), max: iso(4) }
}

const phoneDigits = (value: string) => value.replace(/[^0-9٠-٩]/g, '')

export function validateProfileStep(draft: ProfileDraft, locale: Locale = getLocale()): { text: string; hint: string } | null {
  const en = locale === 'en'
  if (draft.country.trim().length < 2)
    return en
      ? { text: 'Country of residence is required.', hint: 'Select or enter the country where you currently live.' }
      : { text: 'بلد الإقامة مطلوب.', hint: 'اختر أو اكتب البلد الذي تقيم فيه حاليًا.' }
  if (draft.nationality.trim().length < 2)
    return en
      ? { text: 'Nationality is required.', hint: 'Select or enter your nationality.' }
      : { text: 'الجنسية مطلوبة.', hint: 'اختر أو اكتب جنسيتك.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dateOfBirth))
    return en
      ? { text: 'Date of birth is required.', hint: 'Please choose your valid date of birth.' }
      : { text: 'تاريخ الميلاد مطلوب.', hint: 'اختر تاريخ ميلادك الصحيح.' }
  const birth = new Date(draft.dateOfBirth)
  const range = birthDateRange()
  if (!Number.isFinite(birth.getTime()) || birth.toISOString().slice(0, 10) !== draft.dateOfBirth ||
      draft.dateOfBirth < range.min || draft.dateOfBirth > range.max)
    return en
      ? { text: 'Check the date of birth.', hint: 'Choose a valid date for ages 4–110.' }
      : { text: 'راجع تاريخ الميلاد.', hint: 'أدخل تاريخًا صحيحًا لعمر بين ٤ و١١٠ سنوات.' }
  if (draft.gender !== 'male' && draft.gender !== 'female')
    return en
      ? { text: 'Gender is required.', hint: 'Please select Male or Female to match the appropriate circles.' }
      : { text: 'اختيار الجنس مطلوب.', hint: 'اختر ذكر أو أنثى لتخصيص الحلقات المناسبة لك.' }
  if (draft.nativeLanguage.trim().length < 2)
    return en
      ? { text: 'Native language is required.', hint: 'Select or enter your native language.' }
      : { text: 'اللغة الأم مطلوبة.', hint: 'اختر أو اكتب لغتك الأم.' }
  const digits = phoneDigits(draft.phone)
  if (digits.length < 7 || digits.length > 18)
    return en
      ? { text: 'Mobile number is incomplete.', hint: 'Enter a valid mobile number with country code (e.g. +201012345678).' }
      : { text: 'رقم الموبايل غير مكتمل.', hint: 'أدخل رقم موبايل صحيح مع كود الدولة (مثال: +201012345678).' }
  if (!draft.isWhatsappConfirmed) {
    const waDigits = phoneDigits(draft.whatsappPhone)
    if (waDigits.length < 7 || waDigits.length > 18)
      return en
        ? { text: 'WhatsApp number is required.', hint: 'Confirm your mobile number has WhatsApp or provide an alternate WhatsApp number.' }
        : { text: 'رقم الواتساب مطلوب.', hint: 'أكّد أن رقم الموبايل عليه واتساب أو أدخل رقم واتساب بديل صحيح.' }
  }
  const tg = draft.telegramHandle.trim()
  if (tg && !/^(@?[A-Za-z][A-Za-z0-9_]{3,31}|\+?\d{7,18})$/.test(tg))
    return en
      ? { text: 'Invalid Telegram handle format.', hint: 'Enter a username like @username or a valid phone number, or leave it blank.' }
      : { text: 'صيغة حساب تليجرام غير صحيحة.', hint: 'اكتب اليوزرنيم مثل @username أو رقم هاتف صحيح، أو اتركه فارغًا.' }
  return null
}
