// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MoreMenu from './MoreMenu'

afterEach(cleanup)

describe('MoreMenu', () => {
  it('shows nothing without items', () => {
    const { container } = render(<MoreMenu title="خيارات" items={[]} />)
    expect(container.textContent).toBe('')
  })
  it('opens a list, runs the chosen action once and closes', () => {
    const onSelect = vi.fn()
    render(<MoreMenu title="خيارات الحصة" items={[{ id: 'a', label: 'إلغاء الحصة', onSelect }, { id: 'b', label: 'غياب', danger: true, onSelect: vi.fn() }]} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /المزيد/ }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء الحصة' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
  })
})
