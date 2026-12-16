// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import RegisterWizard, { type RegisterFormState } from './RegisterWizard'
import { emptyProfileDraft, validateProfileStep } from './profileOptions'

afterEach(() => cleanup())

function Harness({ onSubmit }: { onSubmit: () => void }) {
  const [val, setVal] = useState<RegisterFormState>(() => ({
    ...emptyProfileDraft(),
    email: '',
    password: '',
    confirmPassword: '',
    accountType: 'student',
  }))
  const [err, setErr] = useState<{ text: string; hint: string } | null>(null)
  return (
    <RegisterWizard
      value={val}
      onChange={setVal}
      saving={false}
      errorHelp={err}
      setErrorHelp={setErr}
      onSubmit={(e) => { e.preventDefault(); onSubmit() }}
    />
  )
}

describe('RegisterWizard (2-step registration + 6-char password)', () => {
  it('accepts a 6-character password on step 1, reveals alternate WhatsApp when unchecked on step 2, and submits', () => {
    const submitted = vi.fn()
    render(<Harness onSubmit={submitted} />)

    fireEvent.change(screen.getByPlaceholderText('مثال: أحمد'), { target: { value: 'أحمد' } })
    fireEvent.change(screen.getByPlaceholderText('مثال: محمود'), { target: { value: 'محمود' } })
    fireEvent.change(screen.getByPlaceholderText('مثال: الشافعي'), { target: { value: 'الشافعي' } })
    fireEvent.change(screen.getByPlaceholderText('name@example.com'), { target: { value: 'ahmed@example.com' } })

    const pwInputs = document.querySelectorAll('input[type="password"]')
    fireEvent.change(pwInputs[0], { target: { value: 'abc123' } })
    fireEvent.change(pwInputs[1], { target: { value: 'abc123' } })

    fireEvent.click(screen.getByRole('button', { name: /التالي: البيانات الشخصية والتواصل/ }))

    // Step 2 is now visible
    expect(screen.getByPlaceholderText('اختر أو اكتب البلد')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('اختر أو اكتب البلد'), { target: { value: 'مصر' } })
    fireEvent.change(screen.getByPlaceholderText('اختر أو اكتب الجنسية'), { target: { value: 'مصري / مصرية' } })
    fireEvent.change(screen.getByLabelText('السنة'), { target: { value: '2001' } })
    expect((screen.getByLabelText('الشهر') as HTMLSelectElement).value).toBe('')
    expect((screen.getByLabelText('اليوم') as HTMLSelectElement).value).toBe('')
    fireEvent.change(screen.getByLabelText('الشهر'), { target: { value: '04' } })
    fireEvent.change(screen.getByLabelText('اليوم'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('radio', { name: 'ذكر' }))
    fireEvent.change(screen.getByPlaceholderText('+201012345678'), { target: { value: '+201012345678' } })

    // Unchecking WhatsApp confirmation reveals alternate WhatsApp field
    const waCheck = screen.getByRole('checkbox')
    fireEvent.click(waCheck)
    expect(screen.getByText(/رقم الواتساب للتواصل/)).toBeTruthy()

    // Re-check WhatsApp confirmation and submit
    fireEvent.click(waCheck)
    fireEvent.click(screen.getByRole('button', { name: /إنشاء الحساب والدخول/ }))
    expect(submitted).toHaveBeenCalledTimes(1)
  })
})

it('accepts Arabic phone digits, requires gender, and rejects future or invalid dates', () => {
  const draft = { ...emptyProfileDraft(), gender: 'female' as const, dateOfBirth: '2001-04-10', phone: '+١٢٠٢٥٥٥٠١١١', country: 'مصر', nationality: 'مصرية' }
  expect(validateProfileStep(draft)).toBeNull()
  expect(validateProfileStep({ ...draft, gender: '' })).not.toBeNull()
  expect(validateProfileStep({...draft, dateOfBirth: '2099-01-01'})).not.toBeNull()
  expect(validateProfileStep({...draft, dateOfBirth: '2001-02-30'})).not.toBeNull()
})
