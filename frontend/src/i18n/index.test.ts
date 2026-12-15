// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_LOCALE, ENABLED_LOCALES, LOCALE_META, getLocale, missingTranslations, resolveLocale, setLocale, subscribeLocale, t, toggleLocale, tr } from './index'
import { ar } from './ar'
import { en } from './en'

describe('i18n bilingual engine', () => {
  afterEach(() => {
    setLocale('ar')
  })

  it('enables both Arabic (RTL) and English (LTR)', () => {
    expect(ENABLED_LOCALES).toEqual(['ar', 'en'])
    expect(resolveLocale('en')).toBe('en')
    expect(resolveLocale('ar')).toBe('ar')
    expect(resolveLocale(null)).toBe(DEFAULT_LOCALE)
    expect(resolveLocale('fr')).toBe(DEFAULT_LOCALE)
  })

  it('switches language, flips lang and dir, and notifies subscribers', () => {
    const doc = document.implementation.createHTMLDocument('x')
    let calls = 0
    const unsub = subscribeLocale(() => { calls += 1 })
    expect(setLocale('en', doc)).toBe('en')
    expect(getLocale()).toBe('en')
    expect(doc.documentElement.lang).toBe('en')
    expect(doc.documentElement.dir).toBe(LOCALE_META.en.dir)
    expect(calls).toBe(1)

    expect(toggleLocale(doc)).toBe('ar')
    expect(doc.documentElement.lang).toBe('ar')
    expect(doc.documentElement.dir).toBe('rtl')
    expect(calls).toBe(2)
    unsub()
  })

  it('keeps Arabic when a language is explicitly disabled', () => {
    const doc = document.implementation.createHTMLDocument('x')
    expect(setLocale('en', doc, ['ar'])).toBe('ar')
    expect(doc.documentElement.dir).toBe('rtl')
  })

  it('fills placeholders in both Arabic and English and supports tr()', () => {
    expect(t('login.greeting', { name: 'منى' }, 'ar')).toBe(ar['login.greeting'].replace('{name}', 'منى'))
    expect(t('login.greeting', { name: 'Mona' }, 'en')).toBe('Welcome, Mona')
    expect(tr('عربي', 'English', 'ar')).toBe('عربي')
    expect(tr('عربي', 'English', 'en')).toBe('English')
  })

  it('has 100% English translation coverage with zero missing or empty texts', () => {
    expect(missingTranslations('en')).toEqual([])
    expect(Object.entries(ar).filter(([, text]) => !text.trim())).toEqual([])
    expect(Object.entries(en).filter(([, text]) => !text.trim())).toEqual([])
  })
})
