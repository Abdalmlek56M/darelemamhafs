// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import LanguageToggle from './LanguageToggle'
import { setLocale, useLocale } from '../../i18n'

function SampleScreen() {
  const { dir, t, tr } = useLocale()
  return (
    <div data-testid="sample" dir={dir}>
      <LanguageToggle />
      <h1>{t('login.title')}</h1>
      <p>{tr('مرحبًا', 'Welcome')}</p>
    </div>
  )
}

describe('LanguageToggle (AR RTL ↔ EN LTR)', () => {
  afterEach(() => {
    cleanup()
    setLocale('ar')
  })

  it('flips lang, dir, and live UI text immediately between Arabic and English', () => {
    render(<SampleScreen />)

    expect(screen.getByTestId('sample').getAttribute('dir')).toBe('rtl')
    expect(screen.getByRole('heading').textContent).toBe('تسجيل الدخول')
    expect(screen.getByText('مرحبًا')).toBeTruthy()

    const toggle = screen.getByRole('button', { name: 'التبديل إلى الإنجليزية' })
    expect(toggle.textContent).toContain('EN')

    fireEvent.click(toggle)

    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
    expect(screen.getByTestId('sample').getAttribute('dir')).toBe('ltr')
    expect(screen.getByRole('heading').textContent).toBe('Sign In')
    expect(screen.getByText('Welcome')).toBeTruthy()

    const backToggle = screen.getByRole('button', { name: 'التبديل إلى العربية' })
    expect(backToggle.textContent).toContain('عربي')

    fireEvent.click(backToggle)
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByRole('heading').textContent).toBe('تسجيل الدخول')
  })
})
