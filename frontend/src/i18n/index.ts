import { useSyncExternalStore } from 'react'
import { ar, type MessageKey } from './ar'
import { en } from './en'

/**
 * Bilingual translation engine (Arabic RTL + English LTR).
 * `ENABLED_LOCALES` enables both `ar` and `en`. Calling `setLocale` updates
 * `document.documentElement.lang`/`dir`, persists to `localStorage['dar-locale']`,
 * and notifies all React components subscribed via `useLocale()`.
 */
export type Locale = 'ar' | 'en'
export const DEFAULT_LOCALE: Locale = 'ar'
export const ENABLED_LOCALES: readonly Locale[] = ['ar', 'en']
export const LOCALE_META: Record<Locale, { dir: 'rtl' | 'ltr'; label: string; short: string }> = {
  ar: { dir: 'rtl', label: 'العربية', short: 'عربي' },
  en: { dir: 'ltr', label: 'English', short: 'EN' },
}
const CATALOGS: Record<Locale, Partial<Record<MessageKey, string>>> = { ar, en }
const STORAGE_KEY = 'dar-locale'

/** The locale to use: a stored choice only counts when that language is enabled. */
export function resolveLocale(stored: string | null | undefined, enabled: readonly Locale[] = ENABLED_LOCALES): Locale {
  return enabled.includes(stored as Locale) ? (stored as Locale) : DEFAULT_LOCALE
}

let current: Locale = DEFAULT_LOCALE
const listeners = new Set<() => void>()

export const getLocale = (): Locale => current
export const getDir = (locale: Locale = current): 'rtl' | 'ltr' => LOCALE_META[locale].dir

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Sets the language and flips `lang`/`dir` on the page. A language that is not enabled is ignored. */
export function setLocale(
  next: Locale,
  doc: Document | null = typeof document === 'undefined' ? null : document,
  enabled: readonly Locale[] = ENABLED_LOCALES,
): Locale {
  const resolved = resolveLocale(next, enabled)
  const changed = resolved !== current
  current = resolved
  if (doc) {
    doc.documentElement.lang = current
    doc.documentElement.dir = LOCALE_META[current].dir
  }
  try { localStorage.setItem(STORAGE_KEY, current) } catch { /* private mode */ }
  if (changed) listeners.forEach((fn) => fn())
  return current
}

export function toggleLocale(doc: Document | null = typeof document === 'undefined' ? null : document): Locale {
  return setLocale(current === 'ar' ? 'en' : 'ar', doc)
}

/** Applies the saved language at start-up. */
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

/** Inline bilingual helper for components: returns English when active, Arabic otherwise. */
export function tr(arText: string, enText: string, locale: Locale = current): string {
  return locale === 'en' ? enText : arText
}

/** Reactive React hook: re-renders automatically when the user toggles AR / EN. */
export function useLocale() {
  const locale = useSyncExternalStore(subscribeLocale, getLocale, () => DEFAULT_LOCALE)
  const dir = LOCALE_META[locale].dir
  const isEn = locale === 'en'
  const isAr = locale === 'ar'
  return {
    locale,
    dir,
    isEn,
    isAr,
    t: (key: MessageKey, params?: Record<string, string | number>) => t(key, params, locale),
    tr: (arText: string, enText: string) => (isEn ? enText : arText),
    setLocale,
    toggleLocale,
  }
}

/** Keys that the target catalog still lacks. */
export const missingTranslations = (locale: Locale = 'en'): MessageKey[] =>
  (Object.keys(ar) as MessageKey[]).filter((key) => !CATALOGS[locale][key])

export type { MessageKey }
