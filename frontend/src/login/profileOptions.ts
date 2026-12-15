import { getLocale, type Locale } from '../i18n'

export type MaritalStatusCode = 'single' | 'married' | 'divorced' | 'widowed' | 'prefer_not_to_say'

export const MARITAL_STATUS_OPTIONS: readonly { code: MaritalStatusCode; labelAr: string; labelEn: string }[] = [
  { code: 'single', labelAr: 'أعزب / عزباء', labelEn: 'Single' },
  { code: 'married', labelAr: 'متزوج / متزوجة', labelEn: 'Married' },
  { code: 'divorced', labelAr: 'مطلق / مطلقة', labelEn: 'Divorced' },
  { code: 'widowed', labelAr: 'أرمل / أرملة', labelEn: 'Widowed' },
  { code: 'prefer_not_to_say', labelAr: 'أفضّل عدم التحديد', labelEn: 'Prefer not to say' },
]

export const COUNTRIES_AR: readonly string[] = [
  'مصر', 'السعودية', 'الإمارات', 'الكويت', 'قطر', 'البحرين', 'عُمان', 'الأردن',
  'فلسطين', 'لبنان', 'سوريا', 'العراق', 'اليمن', 'السودان', 'ليبيا', 'تونس',
  'الجزائر', 'المغرب', 'موريتانيا', 'الصومال', 'جيبوتي', 'جزر القمر',
  'تركيا', 'ماليزيا', 'إندونيسيا', 'باكستان', 'الهند', 'المملكة المتحدة',
  'الولايات المتحدة', 'كندا', 'ألمانيا', 'فرنسا', 'هولندا', 'السويد', 'أستراليا',
]

export const COUNTRIES_EN: readonly string[] = [
  'Egypt', 'Saudi Arabia', 'United Arab Emirates', 'Kuwait', 'Qatar', 'Bahrain', 'Oman', 'Jordan',
  'Palestine', 'Lebanon', 'Syria', 'Iraq', 'Yemen', 'Sudan', 'Libya', 'Tunisia',
  'Algeria', 'Morocco', 'Mauritania', 'Somalia', 'Djibouti', 'Comoros',
  'Turkey', 'Malaysia', 'Indonesia', 'Pakistan', 'India', 'United Kingdom',
  'United States', 'Canada', 'Germany', 'France', 'Netherlands', 'Sweden', 'Australia',
]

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
  if (draft.nativeLanguage.trim().length < 2)
    return en
      ? { text: 'Native language is required.', hint: 'Select or enter your native language.' }
      : { text: 'اللغة الأم مطلوبة.', hint: 'اختر أو اكتب لغتك الأم.' }
  const digits = draft.phone.replace(/[^\d]/g, '')
  if (digits.length < 7 || digits.length > 18)
    return en
      ? { text: 'Mobile number is incomplete.', hint: 'Enter a valid mobile number with country code (e.g. +201012345678).' }
      : { text: 'رقم الموبايل غير مكتمل.', hint: 'أدخل رقم موبايل صحيح مع كود الدولة (مثال: +201012345678).' }
  if (!draft.isWhatsappConfirmed) {
    const waDigits = draft.whatsappPhone.replace(/[^\d]/g, '')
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
