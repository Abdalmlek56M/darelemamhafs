import { ar, type MessageKey } from './ar'
import { en } from './en'

/**
 * Translation infrastructure (docs/ui-ux-master-plan.md §5, phase "English later").
 * Arabic is the only enabled language. English is scaffolded (catalog, dir/lang switching) but NOT enabled:
 * `ENABLED_LOCALES` is the single switch, and nothing in the UI offers a language choice yet.
 * New UI code gets its text from `t('key')`, never from a literal string.
 */
export type Locale = 'ar' | 'en'
export const DEFAULT_LOCALE: Locale = 'ar'
export const ENABLED_LOCALES: readonly Locale[] = ['ar']
export const LOCALE_META: Record<Locale, { dir: 'rtl' | 'ltr'; label: string }> = {
  ar: { dir: 'rtl', label: 'العربية' },
  en: { dir: 'ltr', label: 'English' },
}
const CATALOGS: Record<Locale, Partial<Record<MessageKey, string>>> = { ar, en }
const STORAGE_KEY = 'dar-locale'

/** The locale to use: a stored choice only counts when that language is enabled. */
export function resolveLocale(stored: string | null | undefined, enabled: readonly Locale[] = ENABLED_LOCALES): Locale {
  return enabled.includes(stored as Locale) ? (stored as Locale) : DEFAULT_LOCALE
}

let current: Locale = DEFAULT_LOCALE
export const getLocale = (): Locale => current

/** Sets the language and flips `lang`/`dir` on the page. A language that is not enabled is ignored. */
export function setLocale(next: Locale, doc: Document | null = typeof document === 'undefined' ? null : document, enabled: readonly Locale[] = ENABLED_LOCALES): Locale {
  current = resolveLocale(next, enabled)
  if (doc) { doc.documentElement.lang = current; doc.documentElement.dir = LOCALE_META[current].dir }
  try { localStorage.setItem(STORAGE_KEY, current) } catch { /* private mode */ }
  return current
}

/** Applies the saved language (Arabic unless another one is enabled and chosen) at start-up. */
export function initLocale(): Locale {
  let stored: string | null = null
  try { stored = localStorage.getItem(STORAGE_KEY) } catch { /* private mode */ }
  return setLocale(resolveLocale(stored))
}

/** Looks up a message; a key missing in the current language falls back to Arabic. `{name}` placeholders are filled from `params`. */
export function t(key: MessageKey, params?: Record<string, string | number>, locale: Locale = current): string {
  const text = CATALOGS[locale][key] ?? ar[key]
  return params ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole)) : text
}

/** Keys that the English catalog still lacks: the to-do list for the translation phase. */
export const missingTranslations = (locale: Locale = 'en'): MessageKey[] => (Object.keys(ar) as MessageKey[]).filter((key) => !CATALOGS[locale][key])
export type { MessageKey }
