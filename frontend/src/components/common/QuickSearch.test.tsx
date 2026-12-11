// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import QuickSearch, { type QuickSearchItem } from './QuickSearch'

afterEach(cleanup)

describe('QuickSearch (Ctrl+K)', () => {
  it('opens with Ctrl+K, filters items, and runs the selected action on Enter', () => {
    const onSelect = vi.fn()
    const items: QuickSearchItem[] = [
      { id: 'p1', label: 'لوحة التحكم', group: 'صفحات', onSelect: vi.fn() },
      { id: 's1', label: 'سارة أحمد', hint: 'حلقة النور', group: 'طلاب', onSelect },
    ]
    render(<QuickSearch items={items} />)
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const input = screen.getByLabelText('ابحث عن صفحة أو طالب أو حلقة')
    fireEvent.change(input, { target: { value: 'سارة' } })
    expect(screen.getByText('سارة أحمد')).toBeTruthy()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens on button tap and closes on Escape', () => {
    render(<QuickSearch items={[{ id: 'p1', label: 'الحلقات', group: 'صفحات', onSelect: vi.fn() }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'بحث سريع' }))
    expect(screen.getByRole('dialog', { name: 'البحث السريع' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
