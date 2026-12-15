export type MaritalStatusCode = 'single' | 'married' | 'divorced' | 'widowed' | 'prefer_not_to_say'

export const MARITAL_STATUS_OPTIONS: readonly { code: MaritalStatusCode; labelAr: string; labelEn: string }[] = [
  { code: 'single', labelAr: 'أعزب / عزباء', labelEn: 'Single' },
  { code: 'married', labelAr: 'متزوج / متزوجة', labelEn: 'Married' },
  { code: 'divorced', labelAr: 'مطلق / مطلقة', labelEn: 'Divorced' },
  { code: 'widowed', labelAr: 'أرمل / أرملة', labelEn: 'Widowed' },
  { code: 'prefer_not_to_say', labelAr: 'أفضّل عدم التحديد', labelEn: 'Prefer not to say' },
]

export const COUNTRIES_AR: readonly string[] = [
  'مصر',
  'السعودية',
  'الإمارات',
  'الكويت',
  'قطر',
  'البحرين',
  'عُمان',
  'الأردن',
  'فلسطين',
  'لبنان',
  'سوريا',
  'العراق',
  'اليمن',
  'السودان',
  'ليبيا',
  'تونس',
  'الجزائر',
  'المغرب',
  'موريتانيا',
  'الصومال',
  'جيبوتي',
  'جزر القمر',
  'تركيا',
  'ماليزيا',
  'إندونيسيا',
  'باكستان',
  'الهند',
  'المملكة المتحدة',
  'الولايات المتحدة',
  'كندا',
  'ألمانيا',
  'فرنسا',
  'هولندا',
  'السويد',
  'أستراليا',
]

export const NATIONALITIES_AR: readonly string[] = [
  'مصري / مصرية',
  'سعودي / سعودية',
  'إماراتي / إماراتية',
  'كويتي / كويتية',
  'قطري / قطرية',
  'بحريني / بحرينية',
  'عُماني / عُمانية',
  'أردني / أردنية',
  'فلسطيني / فلسطينية',
  'لبناني / لبنانية',
  'سوري / سورية',
  'عراقي / عراقية',
  'يمني / يمنية',
  'سوداني / سودانية',
  'ليبي / ليبية',
  'تونسي / تونسية',
  'جزائري / جزائرية',
  'مغربي / مغربية',
  'موريتاني / موريتانية',
  'صومالي / صومالية',
  'تركي / تركية',
  'ماليزي / ماليزية',
  'إندونيسي / إندونيسية',
  'باكستاني / باكستانية',
  'هندي / هندية',
  'بريطاني / بريطانية',
  'أمريكي / أمريكية',
  'كندي / كندية',
  'ألماني / ألمانية',
  'فرنسي / فرنسية',
]

export const NATIVE_LANGUAGES_AR: readonly string[] = [
  'العربية',
  'الإنجليزية',
  'الفرنسية',
  'الأردية',
  'التركية',
  'الإندونيسية',
  'الملايوية',
  'الألمانية',
  'الإسبانية',
  'البنغالية',
  'الفارسية',
  'الروسية',
]

export function maritalStatusLabel(code: string | null | undefined): string {
  const found = MARITAL_STATUS_OPTIONS.find((o) => o.code === code)
  return found ? found.labelAr : code || '—'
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

export const emptyProfileDraft = (): ProfileDraft => ({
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
  nativeLanguage: 'العربية',
  maritalStatus: 'single',
})

export function validateProfileStep(draft: ProfileDraft): { text: string; hint: string } | null {
  if (draft.country.trim().length < 2)
    return { text: 'بلد الإقامة مطلوب.', hint: 'اختر أو اكتب البلد الذي تقيم فيه حاليًا.' }
  if (draft.nationality.trim().length < 2)
    return { text: 'الجنسية مطلوبة.', hint: 'اختر أو اكتب جنسيتك.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dateOfBirth))
    return { text: 'تاريخ الميلاد مطلوب.', hint: 'اختر تاريخ ميلادك الصحيح.' }
  if (draft.nativeLanguage.trim().length < 2)
    return { text: 'اللغة الأم مطلوبة.', hint: 'اختر أو اكتب لغتك الأم.' }
  const digits = draft.phone.replace(/[^\d]/g, '')
  if (digits.length < 7 || digits.length > 18)
    return { text: 'رقم الموبايل غير مكتمل.', hint: 'أدخل رقم موبايل صحيح مع كود الدولة (مثال: +201012345678).' }
  if (!draft.isWhatsappConfirmed) {
    const waDigits = draft.whatsappPhone.replace(/[^\d]/g, '')
    if (waDigits.length < 7 || waDigits.length > 18)
      return { text: 'رقم الواتساب مطلوب.', hint: 'أكّد أن رقم الموبايل عليه واتساب أو أدخل رقم واتساب بديل صحيح.' }
  }
  const tg = draft.telegramHandle.trim()
  if (tg && !/^(@?[A-Za-z][A-Za-z0-9_]{3,31}|\+?\d{7,18})$/.test(tg))
    return { text: 'صيغة حساب تليجرام غير صحيحة.', hint: 'اكتب اليوزرنيم مثل @username أو رقم هاتف صحيح، أو اتركه فارغًا.' }
  return null
}
