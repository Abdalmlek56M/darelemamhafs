// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoadState from './LoadState'

afterEach(cleanup)

function renderState(props: Partial<React.ComponentProps<typeof LoadState>>) {
  const onRetry = vi.fn()
  render(<LoadState what="الطلاب" loading={false} error={null} hasData={false} onRetry={onRetry} {...props}><p>المحتوى</p></LoadState>)
  return onRetry
}

describe('LoadState', () => {
  it('a failed request shows an Arabic error with a retry, never the (empty) content', () => {
    const onRetry = renderState({ error: 'HTTP 503' })
    expect(screen.getByRole('alert').textContent).toContain('تعذر تحميل الطلاب')
    expect(screen.queryByText('المحتوى')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'حاول تاني' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
  it('a running first request shows loading, not the empty state', () => {
    renderState({ loading: true })
    expect(screen.getByRole('status').textContent).toContain('جارٍ تحميل الطلاب')
    expect(screen.queryByText('المحتوى')).toBeNull()
  })
  it('a refresh keeps the rows that are already there', () => {
    renderState({ loading: true, hasData: true })
    expect(screen.getByText('المحتوى')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('a failed refresh keeps the old rows and still offers a retry', () => {
    renderState({ error: 'x', hasData: true })
    expect(screen.getByText('المحتوى')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'حاول تاني' })).toBeTruthy()
  })
  it('a finished request shows the content (its own empty state decides what to do next)', () => {
    renderState({})
    expect(screen.getByText('المحتوى')).toBeTruthy()
  })
})
