// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TourEngine from './TourEngine'
import TourLauncher from './TourLauncher'
import { readProgress } from './tourProgress'
import type { TourDefinition } from './tourTypes'

const tour: TourDefinition = {
  id: 'admin',
  version: 1,
  steps: [
    { id: 'a', title: 'الأولى', text: 'نص الأولى' },
    { id: 'b', title: 'الثانية', text: 'نص الثانية', target: 'x.one' },
    { id: 'c', title: 'الغايبة', text: 'مش موجودة', target: 'x.missing', optional: true },
    { id: 'd', title: 'الأخيرة', text: 'نص الأخيرة', target: ['x.hidden', 'x.two'] },
  ],
}

function page() {
  return <div dir="rtl">
    <button data-tour="x.one">واحد</button>
    <button data-tour="x.hidden" id="hidden">مخفي</button>
    <button data-tour="x.two">اتنين</button>
  </div>
}

beforeEach(() => {
  localStorage.clear()
  document.documentElement.dir = 'rtl'
  // jsdom has no layout: say which elements are "on screen".
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (this.id === 'hidden' ? [] : [{}]) as unknown as DOMRectList
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('TourEngine', () => {
  it('shows an accessible dialog with the step count', () => {
    render(<>{page()}<TourEngine tour={tour} onFinish={() => undefined} /></>)
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(title()).toBe('الأولى')
    expect(screen.getByText('الخطوة 1 من 4')).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('1')
    expect(document.activeElement).toBe(dialog)
  })

  it('walks forward, skips an optional step whose element is missing, and ends as done', () => {
    const onFinish = vi.fn()
    const onStep = vi.fn()
    render(<>{page()}<TourEngine tour={tour} onStep={onStep} onFinish={onFinish} /></>)
    fireEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect(title()).toBe('الثانية')
    fireEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect(title()).toBe('الأخيرة')
    expect(onStep.mock.calls.map((c) => c[0])).toEqual([0, 1, 3])
    fireEvent.click(screen.getByRole('button', { name: 'تمام' }))
    expect(onFinish).toHaveBeenCalledWith('done')
  })

  it('goes back over the skipped step too', () => {
    render(<>{page()}<TourEngine tour={tour} startAt={3} onFinish={() => undefined} /></>)
    fireEvent.click(screen.getByRole('button', { name: 'السابق' }))
    expect(title()).toBe('الثانية')
  })

  it('can be skipped at any step: button, close icon and Escape', () => {
    for (const how of ['button', 'icon', 'escape']) {
      const onFinish = vi.fn()
      const { unmount } = render(<>{page()}<TourEngine tour={tour} startAt={1} onFinish={onFinish} /></>)
      if (how === 'button') fireEvent.click(screen.getByRole('button', { name: 'تخطي الجولة' }))
      if (how === 'icon') fireEvent.click(screen.getByRole('button', { name: 'تخطي الجولة وإغلاقها' }))
      if (how === 'escape') fireEvent.keyDown(document, { key: 'Escape' })
      expect(onFinish).toHaveBeenCalledWith('skipped')
      unmount()
    }
  })

  it('arrow keys follow the reading direction (left = next in Arabic)', () => {
    render(<>{page()}<TourEngine tour={tour} onFinish={() => undefined} /></>)
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(title()).toBe('الثانية')
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(title()).toBe('الأولى')
  })

  it('keeps Tab inside the card', () => {
    render(<>{page()}<TourEngine tour={tour} onFinish={() => undefined} /></>)
    const buttons = within()
    buttons[buttons.length - 1].focus()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab' })
    expect(document.activeElement).toBe(buttons[0])
  })

  it('puts the ring on the real element and a card away from it', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 700, left: 20, width: 80, height: 40, right: 100, bottom: 740, x: 20, y: 700, toJSON: () => ({}) })
    window.innerHeight = 800
    render(<>{page()}<TourEngine tour={tour} startAt={1} onFinish={() => undefined} /></>)
    expect(document.querySelector('.tour-spot')).not.toBeNull()
    expect(screen.getByRole('dialog').className).toContain('tour-top')
  })

  it('falls back to a centered card when a required target is missing', () => {
    render(<TourEngine tour={tour} startAt={1} onFinish={() => undefined} />)
    expect(document.querySelector('.tour-spot')).toBeNull()
    expect(screen.getByRole('dialog').className).toContain('tour-center')
  })
})

function title(): string {
  const dialog = screen.getByRole('dialog')
  return document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')?.textContent ?? ''
}

function within(): HTMLElement[] {
  return Array.from(screen.getByRole('dialog').querySelectorAll<HTMLElement>('button'))
}

describe('TourLauncher', () => {
  it('shows nothing without a user and nothing for placeholders', () => {
    const { container, rerender } = render(<TourLauncher tour={tour} userId={null} />)
    expect(container.innerHTML).toBe('')
    rerender(<TourLauncher tour={{ ...tour, placeholder: true }} userId="u1" />)
    expect(container.innerHTML).toBe('')
  })

  it('opens from the help button, remembers the step and resumes there', async () => {
    const { unmount } = render(<>{page()}<TourLauncher tour={tour} userId="u1" /></>)
    fireEvent.click(screen.getByRole('button', { name: 'جولة تعريفية قصيرة' }))
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect(readProgress('admin', 'u1', 1)).toMatchObject({ status: 'inprogress', step: 1 })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(readProgress('admin', 'u1', 1)).toMatchObject({ status: 'skipped' })
    unmount()
  })

  it('offers itself once on the first visit, never again after it was skipped', async () => {
    vi.useFakeTimers()
    const first = render(<>{page()}<TourLauncher tour={tour} userId="u1" auto /></>)
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => { vi.advanceTimersByTime(1000) })
    vi.useRealTimers()
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'تخطي الجولة وإغلاقها' }))
    first.unmount()
    vi.useFakeTimers()
    render(<>{page()}<TourLauncher tour={tour} userId="u1" auto /></>)
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(screen.queryByRole('dialog')).toBeNull()
    vi.useRealTimers()
  })

  it('another person on the same phone gets their own first visit', async () => {
    localStorage.setItem('dar.tour.admin.u1', JSON.stringify({ version: 1, status: 'done', step: 0 }))
    vi.useFakeTimers()
    render(<>{page()}<TourLauncher tour={tour} userId="u2" auto /></>)
    await act(async () => { vi.advanceTimersByTime(1000) })
    vi.useRealTimers()
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })
})
