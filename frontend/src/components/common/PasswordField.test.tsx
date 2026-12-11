// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import PasswordField from './PasswordField'

afterEach(cleanup)

describe('PasswordField', () => {
  it('has a visible label tied to the box and starts hidden', () => {
    render(<PasswordField label="كلمة المرور" hint="8 أحرف على الأقل" />)
    const box = screen.getByLabelText('كلمة المرور') as HTMLInputElement
    expect(box.type).toBe('password')
    expect(box.getAttribute('aria-describedby')).toBeTruthy()
  })
  it('the eye button shows and hides the text and tells assistive tech which state it is in', () => {
    render(<PasswordField label="كلمة المرور" />)
    const toggle = screen.getByRole('button', { name: 'إظهار كلمة المرور' })
    fireEvent.click(toggle)
    expect((screen.getByLabelText('كلمة المرور') as HTMLInputElement).type).toBe('text')
    expect(screen.getByRole('button', { name: 'إخفاء كلمة المرور' }).getAttribute('aria-pressed')).toBe('true')
  })
})
