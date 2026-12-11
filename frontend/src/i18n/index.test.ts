// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOCALE, ENABLED_LOCALES, LOCALE_META, missingTranslations, resolveLocale, setLocale, t } from './index'
import { ar } from './ar'

describe('i18n scaffold', () => {
  it('only Arabic is enabled and English is not offered', () => {
    expect(ENABLED_LOCALES).toEqual(['ar'])
    expect(resolveLocale('en')).toBe(DEFAULT_LOCALE)
    expect(resolveLocale(null)).toBe('ar')
  })
  it('an enabled language can be chosen and flips lang and dir', () => {
    const doc = document.implementation.createHTMLDocument('x')
    expect(setLocale('en', doc, ['ar', 'en'])).toBe('en')
    expect(doc.documentElement.lang).toBe('en')
    expect(doc.documentElement.dir).toBe(LOCALE_META.en.dir)
    expect(setLocale('ar', doc)).toBe('ar')
    expect(doc.documentElement.dir).toBe('rtl')
  })
  it('keeps Arabic when English is requested but not enabled', () => {
    const doc = document.implementation.createHTMLDocument('x')
    expect(setLocale('en', doc)).toBe('ar')
    expect(doc.documentElement.dir).toBe('rtl')
  })
  it('fills placeholders and falls back to Arabic for untranslated keys', () => {
    expect(t('login.greeting', { name: 'منى' })).toBe(ar['login.greeting'].replace('{name}', 'منى'))
    expect(t('login.title', undefined, 'en')).toBe(ar['login.title'])
  })
  it('lists every key English still lacks (the translation to-do)', () => {
    expect(missingTranslations('en').length).toBe(Object.keys(ar).length)
  })
  it('the catalog has no empty texts', () => {
    expect(Object.entries(ar).filter(([, text]) => !text.trim())).toEqual([])
  })
})
